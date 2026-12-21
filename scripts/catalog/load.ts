/**
 * Writes a validated catalogue into Postgres inside one transaction.
 *
 * Safety rules
 *  - Never deletes a product. Products are upserted by their legacy id.
 *  - Refuses to run against a database that already holds products unless
 *    `reconcile` is set. Reconcile replaces only the rows this importer owns (prices,
 *    specs, variants, retailers, ratings, sources and legacy images) for the products in
 *    the JSON. It never touches approved storage images.
 *  - Runs in one transaction: either the whole catalogue loads or nothing changes.
 */
import type { ValidatedCatalog } from "./model";
import type { Product } from "../../src/types";

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface LoadOptions {
  reconcile: boolean;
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

const json = (rows: unknown[]) => JSON.stringify(rows);

async function count(db: Queryable, table: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

export async function loadCatalog(db: Queryable, catalog: ValidatedCatalog, options: LoadOptions): Promise<LoadCounts> {
  const { source, canonical, specDefinitions, sourceRecords } = catalog;
  const existing = await count(db, "products");
  if (existing > 0 && !options.reconcile) {
    throw new Error(
      `The database already holds ${existing} products. Re-run with --reconcile to update them. ` +
        "Reconcile never deletes products."
    );
  }

  await db.query("begin");
  try {
    await db.query(
      `insert into public.brands (id, name, origin, website)
       select id, name, origin, website
       from jsonb_to_recordset($1::jsonb) as x(id text, name text, origin text, website text)
       on conflict (id) do update set name = excluded.name, origin = excluded.origin, website = excluded.website`,
      [json(source.brands)]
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
      `insert into public.retailers (id, name, homepage)
       select id, name, homepage from jsonb_to_recordset($1::jsonb) as x(id text, name text, homepage text)
       on conflict (id) do update set name = excluded.name, homepage = excluded.homepage`,
      [json(source.retailers)]
    );
    await db.query(
      `insert into public.sources (url, title)
       select url, title from jsonb_to_recordset($1::jsonb) as x(url text, title text)
       on conflict (url) do update set title = excluded.title`,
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
          catalogue_position = excluded.catalogue_position, publication_status = 'published',
          updated_at = now()`,
      [json(productRows)]
    );

    const { rows: idRows } = await db.query<{ id: string; legacy_id: string }>(
      `select id, legacy_id from public.products where legacy_id = any($1::text[])`,
      [canonical.map((p) => p.id)]
    );
    const productId = new Map(idRows.map((r) => [r.legacy_id, r.id]));
    const ids = canonical.map((p) => productId.get(p.id)!);

    // Replace the child rows this importer owns for these products.
    await db.query(`delete from public.product_images where product_id = any($1::uuid[]) and review_status = 'legacy_unverified'`, [ids]);
    await db.query(`delete from public.product_sources where product_id = any($1::uuid[])`, [ids]);
    await db.query(`delete from public.product_retailer_ratings where product_id = any($1::uuid[])`, [ids]);
    await db.query(`delete from public.product_retailers where product_id = any($1::uuid[])`, [ids]);
    await db.query(`delete from public.product_specs where product_id = any($1::uuid[])`, [ids]);
    await db.query(`delete from public.prices where product_id = any($1::uuid[])`, [ids]);
    await db.query(`delete from public.product_variants where product_id = any($1::uuid[])`, [ids]);

    // Variants and their prices.
    const variantInput = canonical.flatMap((p) =>
      (p.variants ?? []).map((v, position) => ({ product_id: productId.get(p.id), position, label: v.label, price: v.priceINR }))
    );
    const { rows: variantRows } = await db.query<{ id: string; product_id: string; position: number }>(
      `insert into public.product_variants (product_id, position, label)
       select product_id, position, label
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, position int, label text)
       returning id, product_id, position`,
      [json(variantInput.map(({ product_id, position, label }) => ({ product_id, position, label })))]
    );
    const variantId = new Map(variantRows.map((r) => [`${r.product_id}|${r.position}`, r.id]));

    const priceRows = [
      ...canonical.map((p) => ({
        product_id: productId.get(p.id),
        variant_id: null,
        amount: p.startingPriceINR,
        price_status: p.priceStatus,
        observed_on: p.dataCompiledOn,
      })),
      ...canonical.flatMap((p) =>
        (p.variants ?? []).map((v, position) => ({
          product_id: productId.get(p.id),
          variant_id: variantId.get(`${productId.get(p.id)}|${position}`),
          amount: v.priceINR,
          price_status: p.priceStatus,
          observed_on: p.dataCompiledOn,
        }))
      ),
    ];
    await db.query(
      `insert into public.prices (product_id, variant_id, amount, price_status, observed_on)
       select product_id, variant_id, amount, price_status, observed_on
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, variant_id uuid, amount numeric,
            price_status text, observed_on date)`,
      [json(priceRows)]
    );

    // Retailers, in the order the website lists them, and their ratings.
    const retailerRows = canonical.flatMap((p) =>
      p.retailerIds.map((retailerId, position) => ({ product_id: productId.get(p.id), retailer_id: retailerId, position }))
    );
    await db.query(
      `insert into public.product_retailers (product_id, retailer_id, position)
       select product_id, retailer_id, position
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, retailer_id text, position int)`,
      [json(retailerRows)]
    );
    const ratingRows = canonical.flatMap((p) =>
      p.retailerRatings.map((r, position) => ({
        product_id: productId.get(p.id),
        retailer_id: r.retailerId,
        position,
        score: r.score,
        review_count: r.reviewCount,
        product_url: r.productUrl,
        last_verified: r.lastVerified,
      }))
    );
    await db.query(
      `insert into public.product_retailer_ratings (product_id, retailer_id, position, score, review_count, product_url, last_verified)
       select product_id, retailer_id, position, score, review_count, product_url, last_verified
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, retailer_id text, position int,
            score numeric, review_count int, product_url text, last_verified date)`,
      [json(ratingRows)]
    );

    // Specifications. A null in the JSON is stored as an explicit unknown row.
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
            value_number numeric, value_text text, value_boolean boolean)`,
      [json(specRows)]
    );

    // Sources, with the page and the date each record was checked against it.
    const productSourceRows = canonical.flatMap((p) =>
      (p.sources ?? []).map((s, position) => ({
        product_id: productId.get(p.id),
        position,
        url: s.url,
        covers: s.covers,
        checked_on: s.checkedOn,
      }))
    );
    await db.query(
      `insert into public.product_sources (product_id, position, source_id, covers, checked_on)
       select x.product_id, x.position, s.id, x.covers, x.checked_on
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, position int, url text, covers text, checked_on date)
       join public.sources s on s.url = x.url`,
      [json(productSourceRows)]
    );

    // Legacy images keep their existing public paths and are marked unverified.
    const imageRows = canonical.flatMap((p) =>
      p.images.map((img, position) => ({ product_id: productId.get(p.id), position, public_path: img.src, alt: img.alt }))
    );
    await db.query(
      `insert into public.product_images (product_id, position, public_path, alt, review_status)
       select product_id, position, public_path, alt, 'legacy_unverified'
       from jsonb_to_recordset($1::jsonb) as x(product_id uuid, position int, public_path text, alt text)`,
      [json(imageRows)]
    );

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
