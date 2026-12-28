/**
 * Writes a validated catalogue into Postgres inside one transaction.
 *
 * Safety rules
 *  - Never deletes a product. Products are upserted by their legacy id, and the
 *    publication status of an existing product is never changed by an import.
 *  - A fresh database is loaded directly.
 *  - A database that already holds products is only updated with `reconcile`. Before any
 *    write, a preflight compares it with the JSON:
 *      * an existing product whose published data would change, or whose status is not
 *        published, is reported;
 *      * a child table holding rows the import would replace (for example price history
 *        added by hand) is reported;
 *    and the run stops unless `acceptChanges` is given. Either way nothing is written.
 *  - Everything (preflight, writes and the parity check) runs in one transaction. Any
 *    failure rolls the whole load back.
 */
import type { ValidatedCatalog } from "./model";
import type { Product } from "../../src/types";
import { diffProducts, publicScope, readCatalogRead } from "./parity";
import {
  configurationKey,
  flushEvents,
  syncPrices,
  syncVariants,
  type DesiredPrice,
  type VerificationEvent,
} from "./sync";

/** Shift used to move rows out of the way while a child table is rewritten. */
const SHIFT = 100000;

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface LoadOptions {
  reconcile: boolean;
  /** Allow a reconcile that would change existing data. Off by default. */
  acceptChanges?: boolean;
  /**
   * Runs inside the transaction, after the rows are written and before commit. It returns
   * the number of parity differences. Any difference rolls the whole load back.
   */
  verify?: () => Promise<number>;
}

export interface LoadCounts {
  brands: number;
  categories: number;
  retailers: number;
  sources: number;
  specDefinitions: number;
  products: number;
  variants: number;
  prices: number;
  specs: number;
  retailerLinks: number;
  retailerRatings: number;
  productSources: number;
  legacyImages: number;
}

export interface Preflight {
  /** Existing products whose published data would change. */
  changedProducts: { productId: string; fields: string[] }[];
  /** Existing products that are not published (for example archived). */
  unpublishedProducts: string[];
  /** Child-table rows that would be replaced, per table, for existing products. */
  rowMismatches: { table: string; productId: string; expected: number; actual: number }[];
  /** Published database products that are not in the JSON. Kept, never deleted. */
  databaseOnly: string[];
  /** Products in the JSON that are new to the database. */
  newProducts: string[];
}

export function hasChanges(p: Preflight): boolean {
  return p.changedProducts.length > 0 || p.unpublishedProducts.length > 0 || p.rowMismatches.length > 0;
}

const json = (rows: unknown[]) => JSON.stringify(rows);

async function count(db: Queryable, table: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

/** Compares the database with the JSON for products that already exist. Read-only. */
export async function preflightReconcile(db: Queryable, catalog: ValidatedCatalog): Promise<Preflight> {
  const expected = catalog.canonical;
  const expectedIds = new Set(expected.map((p) => p.id));
  const { rows: existingRows } = await db.query<{ legacy_id: string; id: string; publication_status: string }>(
    "select legacy_id, id, publication_status from public.products"
  );
  const existing = new Map(existingRows.map((r) => [r.legacy_id, r]));
  const existingExpected = expected.filter((p) => existing.has(p.id));

  const report: Preflight = {
    changedProducts: [],
    unpublishedProducts: [],
    rowMismatches: [],
    databaseOnly: existingRows.filter((r) => !expectedIds.has(r.legacy_id) && r.publication_status === "published").map((r) => r.legacy_id),
    newProducts: expected.filter((p) => !existing.has(p.id)).map((p) => p.id),
  };

  for (const p of existingExpected) {
    if (existing.get(p.id)!.publication_status !== "published") report.unpublishedProducts.push(p.id);
  }

  // Field-level changes, for products that are published and therefore visible to the read model.
  const publishedExpected = existingExpected.filter((p) => existing.get(p.id)!.publication_status === "published");
  const actual = await readCatalogRead(db as Parameters<typeof readCatalogRead>[0]);
  for (const d of diffProducts(publicScope(publishedExpected), actual.filter((p) => existing.has(p.id)))) {
    if (d.productId === "(catalogue)" || d.field === "(missing)" || d.field === "order") continue;
    const entry = report.changedProducts.find((c) => c.productId === d.productId);
    if (entry) entry.fields.push(d.field);
    else report.changedProducts.push({ productId: d.productId, fields: [d.field] });
  }

  // Row counts in the child tables that a reconcile would replace.
  const ids = existingExpected.map((p) => existing.get(p.id)!.id);
  const idOf = new Map(existingExpected.map((p) => [p.id, existing.get(p.id)!.id]));
  if (ids.length > 0) {
    const tables: { table: string; sql: string; expect: (p: Product) => number }[] = [
      { table: "prices", sql: "select product_id::text as k, count(*)::int as n from public.prices where product_id = any($1::uuid[]) group by 1", expect: (p) => 1 + (p.variants?.length ?? 0) },
      { table: "product_variants", sql: "select product_id::text as k, count(*)::int as n from public.product_variants where product_id = any($1::uuid[]) and retired_at is null group by 1", expect: (p) => p.variants?.length ?? 0 },
      { table: "product_specs", sql: "select product_id::text as k, count(*)::int as n from public.product_specs where product_id = any($1::uuid[]) group by 1", expect: (p) => Object.keys(p.specs).length },
      { table: "product_retailers", sql: "select product_id::text as k, count(*)::int as n from public.product_retailers where product_id = any($1::uuid[]) group by 1", expect: (p) => p.retailerIds.length },
      { table: "product_retailer_ratings", sql: "select product_id::text as k, count(*)::int as n from public.product_retailer_ratings where product_id = any($1::uuid[]) group by 1", expect: (p) => p.retailerRatings.length },
      { table: "product_sources", sql: "select product_id::text as k, count(*)::int as n from public.product_sources where product_id = any($1::uuid[]) group by 1", expect: (p) => p.sources.length },
      { table: "product_images (legacy)", sql: "select product_id::text as k, count(*)::int as n from public.product_images where product_id = any($1::uuid[]) and review_status = 'legacy_unverified' group by 1", expect: (p) => p.images.filter((i) => i.reviewStatus === "legacy_unverified").length },
    ];
    for (const t of tables) {
      const { rows } = await db.query<{ k: string; n: number }>(t.sql, [ids]);
      const actualCounts = new Map(rows.map((r) => [r.k, r.n]));
      for (const p of existingExpected) {
        const dbId = idOf.get(p.id)!;
        const got = actualCounts.get(dbId) ?? 0;
        const want = t.expect(p);
        if (got !== want) report.rowMismatches.push({ table: t.table, productId: p.id, expected: want, actual: got });
      }
    }
  }
  return report;
}

export function describePreflight(p: Preflight): string[] {
  const lines: string[] = [];
  for (const c of p.changedProducts) lines.push(`changed: ${c.productId} (${c.fields.join(", ")})`);
  for (const id of p.unpublishedProducts) lines.push(`not published in the database: ${id}`);
  for (const m of p.rowMismatches) lines.push(`${m.table} for ${m.productId}: database has ${m.actual}, JSON has ${m.expected}`);
  return lines;
}

export async function loadCatalog(db: Queryable, catalog: ValidatedCatalog, options: LoadOptions): Promise<LoadCounts> {
  const { source, canonical, specDefinitions, sourceRecords } = catalog;
  await db.query("begin");
  try {
    // One importer at a time. The lock is transaction-scoped: it is taken before any read or
    // write below and released automatically on commit or rollback, so a failed run never leaves
    // it held. Two concurrent runs therefore queue instead of interleaving their preflight and writes.
    await db.query("select pg_advisory_xact_lock(hashtext('gizmatch:catalogue-import'))");
    const existing = await count(db, "products");
    if (existing > 0 && !options.reconcile) {
      throw new Error(
        `The database already holds ${existing} products. Re-run with --reconcile to update them. ` +
          "Reconcile never deletes products."
      );
    }
    if (existing > 0) {
      const report = await preflightReconcile(db, catalog);
      if (report.databaseOnly.length) {
        console.log(`Kept (in the database, not in the JSON, not deleted): ${report.databaseOnly.join(", ")}`);
      }
      if (hasChanges(report) && !options.acceptChanges) {
        const lines = describePreflight(report).slice(0, 40);
        throw new Error(
          "Reconcile would change existing data. Nothing was written. Review the changes, then re-run " +
            "with --accept-changes if they are intended:\n  " + lines.join("\n  ")
        );
      }
    }

    await db.query(
      `insert into public.brands (id, name, origin, website, position)
       select id, name, origin, website, position
       from jsonb_to_recordset($1::jsonb) as x(id text, name text, origin text, website text, position int)
       on conflict (id) do update set name = excluded.name, origin = excluded.origin, website = excluded.website,
         position = excluded.position`,
      [json(source.brands.map((b, i) => ({ ...b, position: i })))]
    );
    await db.query(
      `insert into public.categories (id, name, short_name, path, description, icon, accent, sort_order)
       select id, name, short_name, path, description, icon, accent, sort_order
       from jsonb_to_recordset($1::jsonb) as x(id text, name text, short_name text, path text,
            description text, icon text, accent text, sort_order int)
       on conflict (id) do update set name = excluded.name, short_name = excluded.short_name,
         path = excluded.path, description = excluded.description, icon = excluded.icon,
         accent = excluded.accent, sort_order = excluded.sort_order`,
      [json(source.categories.map((c, i) => ({ ...c, short_name: c.shortName, sort_order: i })))]
    );
    await db.query(
      `insert into public.retailers (id, name, homepage, position)
       select id, name, homepage, position
       from jsonb_to_recordset($1::jsonb) as x(id text, name text, homepage text, position int)
       on conflict (id) do update set name = excluded.name, homepage = excluded.homepage, position = excluded.position`,
      [json(source.retailers.map((r, i) => ({ ...r, position: i })))]
    );
    await db.query(
      `insert into public.sources (url, title, source_type)
       select url, title, "sourceType" from jsonb_to_recordset($1::jsonb) as x(url text, title text, "sourceType" text)
       on conflict (url) do update set title = excluded.title,
         source_type = coalesce(excluded.source_type, public.sources.source_type)`,
      [json(sourceRecords)]
    );
    await db.query(
      `insert into public.spec_definitions (category_id, spec_key, label, value_type, unit, group_title)
       select category_id, spec_key, label, value_type, unit, group_title
       from jsonb_to_recordset($1::jsonb) as x(category_id text, spec_key text, label text,
            value_type text, unit text, group_title text)
       on conflict (category_id, spec_key) do update set label = excluded.label,
         value_type = excluded.value_type, unit = excluded.unit, group_title = excluded.group_title`,
      [json(specDefinitions.map((d) => ({
        category_id: d.categoryId, spec_key: d.specKey, label: d.label,
        value_type: d.valueType, unit: d.unit, group_title: d.groupTitle,
      })))]
    );

    const productRows = canonical.map((p, i) => productRow(p, i));
    // publication_status is deliberately absent from the update list: an import never
    // republishes or archives a product.
    await db.query(
      `insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview,
          keywords, key_features, pros, cons, status, launched_on, announced_on, release_region,
          popularity_rank, source_name, source_url, data_compiled_on, catalogue_position, publication_status)
       select legacy_id, slug, brand_id, category_id, name, model, overview,
          keywords, key_features, pros, cons, status, launched_on, announced_on, release_region,
          popularity_rank, source_name, source_url, data_compiled_on, catalogue_position, 'published'
       from jsonb_to_recordset($1::jsonb) as x(legacy_id text, slug text, brand_id text, category_id text,
          name text, model text, overview text, keywords text[], key_features text[], pros text[],
          cons text[], status text, launched_on date, announced_on date, release_region text,
          popularity_rank int, source_name text, source_url text, data_compiled_on date,
          catalogue_position int)
       on conflict (legacy_id) do update set
          slug = excluded.slug, brand_id = excluded.brand_id, category_id = excluded.category_id,
          name = excluded.name, model = excluded.model, overview = excluded.overview,
          keywords = excluded.keywords, key_features = excluded.key_features, pros = excluded.pros,
          cons = excluded.cons, status = excluded.status, launched_on = excluded.launched_on,
          announced_on = excluded.announced_on, release_region = excluded.release_region,
          popularity_rank = excluded.popularity_rank, source_name = excluded.source_name,
          source_url = excluded.source_url, data_compiled_on = excluded.data_compiled_on,
          catalogue_position = excluded.catalogue_position, updated_at = now()`,
      [json(productRows)]
    );

    const { rows: idRows } = await db.query<{ id: string; legacy_id: string }>(
      `select id, legacy_id from public.products where legacy_id = any($1::text[])`,
      [canonical.map((p) => p.id)]
    );
    const productId = new Map(idRows.map((r) => [r.legacy_id, r.id]));
    const ids = canonical.map((p) => productId.get(p.id)!);

    // Reconcile the child rows. Nothing a verified value depends on is deleted: variants are
    // retired, prices are history, and verified rows raise a conflict. Rows the JSON owns and
    // no longer lists are removed, and each removal is recorded in verification_events.
    const events: VerificationEvent[] = [];
    const variantIds = await syncVariants(
      db,
      canonical.map((p) => ({
        productId: productId.get(p.id)!,
        seenOn: p.dataCompiledOn,
        variants: (p.variants ?? []).map((v, position) => ({ label: v.label, priceINR: v.priceINR, position })),
      })),
      events
    );

    const priceRows: DesiredPrice[] = [
      ...canonical.map((p) => ({
        product_id: productId.get(p.id)!,
        variant_id: null,
        amount: p.startingPriceINR,
        price_status: p.priceStatus,
        observed_on: p.dataCompiledOn,
      })),
      ...canonical.flatMap((p) =>
        (p.variants ?? []).map((v) => ({
          product_id: productId.get(p.id)!,
          variant_id: variantIds.get(`${productId.get(p.id)}|${configurationKey(v.label)}`) ?? null,
          amount: v.priceINR,
          price_status: p.priceStatus,
          observed_on: p.dataCompiledOn,
        }))
      ),
    ];
    await syncPrices(db, priceRows, events);

    // Retailers and their ratings. Positions are unique per product, so existing rows are
    // shifted out of the way first; rows that are not written again are pruned at the end.
    await db.query(`update public.product_retailers set position = position + ${SHIFT} where product_id = any($1::uuid[])`, [ids]);
    await db.query(
      `insert into public.product_retailers (product_id, retailer_id, position)
       select product_id, retailer_id, position
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, retailer_id text, position int)
       on conflict (product_id, retailer_id) do update set position = excluded.position`,
      [json(canonical.flatMap((p) => p.retailerIds.map((retailerId, position) => ({ product_id: productId.get(p.id), retailer_id: retailerId, position }))))]
    );

    await db.query(`update public.product_retailer_ratings set position = position + ${SHIFT} where product_id = any($1::uuid[])`, [ids]);
    await db.query(
      `insert into public.product_retailer_ratings (product_id, retailer_id, position, score, review_count, product_url, last_verified)
       select product_id, retailer_id, position, score, review_count, product_url, last_verified
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, retailer_id text, position int,
            score numeric, review_count int, product_url text, last_verified date)
       on conflict (product_id, retailer_id) do update set position = excluded.position, score = excluded.score,
         review_count = excluded.review_count, product_url = excluded.product_url, last_verified = excluded.last_verified`,
      [json(canonical.flatMap((p) => p.retailerRatings.map((r, position) => ({
        product_id: productId.get(p.id), retailer_id: r.retailerId, position, score: r.score,
        review_count: r.reviewCount, product_url: r.productUrl, last_verified: r.lastVerified,
      }))))]
    );
    const prunedRatings = await db.query<{ product_id: string; retailer_id: string }>(
      `delete from public.product_retailer_ratings where product_id = any($1::uuid[]) and position >= ${SHIFT}
       returning product_id, retailer_id`,
      [ids]
    );
    const prunedRetailers = await db.query<{ product_id: string; retailer_id: string }>(
      `delete from public.product_retailers where product_id = any($1::uuid[]) and position >= ${SHIFT}
       returning product_id, retailer_id`,
      [ids]
    );
    for (const r of [...prunedRatings.rows, ...prunedRetailers.rows]) {
      events.push({ entity_type: "product", entity_id: r.product_id, field: `retailer ${r.retailer_id}`, note: "removed from JSON" });
    }

    // Specifications: one row per product and key, with explicit unknowns kept as null.
    const specRows = canonical.flatMap((p) =>
      Object.entries(p.specs).map(([key, value]) => ({
        product_id: productId.get(p.id),
        category_id: p.categoryId,
        spec_key: key,
        value_number: typeof value === "number" ? value : null,
        value_text: typeof value === "string" ? value : null,
        value_boolean: typeof value === "boolean" ? value : null,
      }))
    );
    await db.query(
      `insert into public.product_specs (product_id, category_id, spec_key, value_number, value_text, value_boolean)
       select product_id, category_id, spec_key, value_number, value_text, value_boolean
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, category_id text, spec_key text,
            value_number numeric, value_text text, value_boolean boolean)
       on conflict (product_id, spec_key) do update set category_id = excluded.category_id,
         value_number = excluded.value_number, value_text = excluded.value_text, value_boolean = excluded.value_boolean`,
      [json(specRows)]
    );
    const prunedSpecs = await db.query<{ product_id: string; spec_key: string }>(
      `delete from public.product_specs s where s.product_id = any($2::uuid[])
         and not exists (select 1 from jsonb_to_recordset($1::jsonb) as x(product_id uuid, spec_key text)
                         where x.product_id = s.product_id and x.spec_key = s.spec_key)
       returning s.product_id, s.spec_key`,
      [json(specRows.map((r) => ({ product_id: r.product_id, spec_key: r.spec_key }))), ids]
    );
    for (const r of prunedSpecs.rows) {
      events.push({ entity_type: "spec", entity_id: r.product_id, field: r.spec_key, note: "removed from JSON" });
    }

    // Sources, shifted and rewritten the same way (positions are unique per product).
    await db.query(`update public.product_sources set position = position + ${SHIFT} where product_id = any($1::uuid[])`, [ids]);
    await db.query(
      `insert into public.product_sources (product_id, position, source_id, covers, checked_on)
       select x.product_id, x.position, s.id, x.covers, x.checked_on
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, position int, url text, covers text, checked_on date)
       join public.sources s on s.url = x.url`,
      [json(canonical.flatMap((p) => (p.sources ?? []).map((s, position) => ({
        product_id: productId.get(p.id), position, url: s.url, covers: s.covers, checked_on: s.checkedOn,
      }))))]
    );
    await db.query(`delete from public.product_sources where product_id = any($1::uuid[]) and position >= ${SHIFT}`, [ids]);

    // Legacy images only. A reviewed image is never touched; a legacy image cannot take a
    // position a reviewed image holds, so such a clash fails the load instead of overwriting it.
    await db.query(
      `update public.product_images set position = position + ${SHIFT}
       where product_id = any($1::uuid[]) and review_status = 'legacy_unverified'`,
      [ids]
    );
    const imageRows = canonical.flatMap((p) =>
      p.images.map((img, position) => ({ product_id: productId.get(p.id), position, public_path: img.src, alt: img.alt }))
    );
    await db.query(
      `insert into public.product_images (product_id, position, public_path, alt, review_status)
       select product_id, position, public_path, alt, 'legacy_unverified'
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, position int, public_path text, alt text)`,
      [json(imageRows)]
    );
    await db.query(
      `delete from public.product_images where product_id = any($1::uuid[])
         and review_status = 'legacy_unverified' and position >= ${SHIFT}`,
      [ids]
    );

    await flushEvents(db, events);

    if (options.verify) {
      const differences = await options.verify();
      if (differences > 0) throw new Error(`Parity failed with ${differences} field differences; nothing was written.`);
    }
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  }

  return {
    brands: await count(db, "brands"),
    categories: await count(db, "categories"),
    retailers: await count(db, "retailers"),
    sources: await count(db, "sources"),
    specDefinitions: await count(db, "spec_definitions"),
    products: await count(db, "products"),
    variants: await count(db, "product_variants"),
    prices: await count(db, "prices"),
    specs: await count(db, "product_specs"),
    retailerLinks: await count(db, "product_retailers"),
    retailerRatings: await count(db, "product_retailer_ratings"),
    productSources: await count(db, "product_sources"),
    legacyImages: await count(db, "product_images"),
  };
}

function productRow(p: Product, position: number) {
  return {
    legacy_id: p.id,
    slug: p.slug,
    brand_id: p.brandId,
    category_id: p.categoryId,
    name: p.name,
    model: p.model,
    overview: p.overview,
    keywords: p.keywords,
    key_features: p.keyFeatures,
    pros: p.pros,
    cons: p.cons,
    status: p.status,
    launched_on: p.launchedOn,
    announced_on: p.announcedOn ?? null,
    release_region: p.releaseRegion ?? null,
    popularity_rank: p.popularityRank ?? null,
    source_name: p.source.name,
    source_url: p.source.url ?? null,
    data_compiled_on: p.dataCompiledOn,
    catalogue_position: position,
  };
}
