import type { Queryable } from "./db";
import {
  configurationKeyFor,
  type ListingInput,
  type PriceInput,
  type ProductInput,
  type VariantInput,
  validateProductUrl,
} from "@/lib/catalogue-validation";

/**
 * Catalogue administration queries. Every write runs as the database role gizmatch_admin (migration 20261228000000),
 * so the database enforces the same limits even if this code were wrong. Every variant and listing operation is
 * scoped to its product, so a link or price can only be attached to a variant of the product being edited.
 */

export class CatalogueError extends Error {
  constructor(
    readonly code: "validation" | "not_found" | "conflict" | "locked" | "not_allowed" | "invalid_reference",
    message: string
  ) {
    super(message);
    this.name = "CatalogueError";
  }
}

/** Translates a database error into a safe, specific message. Raw database text is never shown to the administrator. */
function translate(error: unknown): never {
  if (error instanceof CatalogueError) throw error;
  const code = (error as { code?: string }).code ?? "";
  if (code === "23505") throw new CatalogueError("conflict", "That already exists for this product.");
  if (code === "42501") {
    const message = String((error as { message?: string }).message ?? "");
    if (/row-level security/i.test(message)) {
      throw new CatalogueError("locked", "This record is verified and locked, or the change is not allowed for it. A curator must correct verified data.");
    }
    throw new CatalogueError("not_allowed", "The catalogue role is not allowed to make this change.");
  }
  if (code === "23503") throw new CatalogueError("invalid_reference", "A referenced record does not exist.");
  if (code === "23514") throw new CatalogueError("validation", "The change does not meet the catalogue rules.");
  // Raised by the specification trigger: a value of the wrong type, or a field from another category.
  if (code === "P0001") throw new CatalogueError("validation", "A specification does not match this product category or its value type.");
  throw error;
}

export interface AdminProductSummary {
  id: string;
  slug: string;
  name: string;
  model: string;
  brandName: string;
  categoryId: string;
  categoryName: string;
  status: string;
  launchedOn: string;
  publicationStatus: string;
  variantCount: number;
  listingCount: number;
}

export async function listCatalogueProducts(db: Queryable): Promise<AdminProductSummary[]> {
  const { rows } = await db.query<Record<string, unknown>>(
    `select p.id, p.slug, p.name, p.model, p.status, p.launched_on::text as launched_on, p.publication_status,
            b.name as brand_name, c.id as category_id, c.name as category_name,
            (select count(*) from public.product_variants v where v.product_id = p.id and v.retired_at is null)::int as variant_count,
            (select count(*) from public.variant_listings l join public.product_variants v on v.id = l.variant_id
               where v.product_id = p.id)::int as listing_count
       from public.products p
       join public.brands b on b.id = p.brand_id
       join public.categories c on c.id = p.category_id
      order by p.catalogue_position, p.name`
  );
  return rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    model: String(r.model),
    brandName: String(r.brand_name),
    categoryId: String(r.category_id),
    categoryName: String(r.category_name),
    status: String(r.status),
    launchedOn: String(r.launched_on),
    publicationStatus: String(r.publication_status),
    variantCount: Number(r.variant_count),
    listingCount: Number(r.listing_count),
  }));
}

export interface AdminVariant {
  id: string;
  label: string;
  position: number;
  ramGb: number | null;
  storageGb: number | null;
  colour: string | null;
  processor: string | null;
  gpu: string | null;
  connectivity: string | null;
  caseSizeMm: number | null;
  marketCode: string | null;
  isVerified: boolean;
  statusText: string;
  retiredAt: string | null;
  listings: AdminListing[];
  prices: AdminPrice[];
}

export interface AdminListing {
  id: string;
  retailerId: string;
  retailerName: string;
  productUrl: string;
  retailerSku: string | null;
  linkStatus: string;
  checkedOn: string | null;
}

export interface AdminPrice {
  id: string;
  retailerId: string | null;
  amount: string;
  observedOn: string;
  sourceTitle: string;
  sourceUrl: string;
}

export interface AdminProductDetail {
  product: {
    id: string;
    slug: string;
    name: string;
    model: string;
    overview: string;
    brandId: string;
    brandName: string;
    categoryId: string;
    categoryName: string;
    status: string;
    launchedOn: string;
    announcedOn: string | null;
    releaseRegion: string | null;
    publicationStatus: string;
    sourceName: string;
    sourceUrl: string | null;
  };
  variants: AdminVariant[];
  retailers: { id: string; name: string; homepage: string }[];
}

export async function getCatalogueProduct(db: Queryable, productId: string): Promise<AdminProductDetail | null> {
  const productRows = await db.query<Record<string, unknown>>(
    `select p.id, p.slug, p.name, p.model, p.overview, p.status, p.launched_on::text as launched_on,
            p.announced_on::text as announced_on, p.release_region, p.publication_status, p.source_name, p.source_url,
            p.brand_id, b.name as brand_name, p.category_id, c.name as category_name
       from public.products p
       join public.brands b on b.id = p.brand_id
       join public.categories c on c.id = p.category_id
      where p.id = $1`,
    [productId]
  );
  const p = productRows.rows[0];
  if (!p) return null;

  const variantRows = await db.query<Record<string, unknown>>(
    `select id, label, position, ram_gb, storage_gb, colour, processor, gpu, connectivity, case_size_mm, market_code,
            verification_status, retired_at::text as retired_at
       from public.product_variants where product_id = $1 order by position`,
    [productId]
  );
  const listingRows = await db.query<Record<string, unknown>>(
    `select l.id, l.variant_id, l.retailer_id, r.name as retailer_name, l.product_url, l.retailer_sku,
            l.link_status, l.checked_on::text as checked_on
       from public.variant_listings l
       join public.product_variants v on v.id = l.variant_id
       join public.retailers r on r.id = l.retailer_id
      where v.product_id = $1
      order by r.name`,
    [productId]
  );
  const priceRows = await db.query<Record<string, unknown>>(
    `select pr.id, pr.variant_id, pr.retailer_id, pr.amount::text as amount, pr.observed_on::text as observed_on,
            s.title as source_title, s.url as source_url
       from public.prices pr
       join public.sources s on s.id = pr.source_id
      where pr.product_id = $1 and pr.price_status = 'verified'
      order by pr.observed_on desc, pr.created_at desc`,
    [productId]
  );
  const retailerRows = await db.query<Record<string, unknown>>(
    "select id, name, homepage from public.retailers order by name"
  );

  const variants: AdminVariant[] = variantRows.rows.map((v) => ({
    id: String(v.id),
    label: String(v.label),
    position: Number(v.position),
    ramGb: v.ram_gb === null ? null : Number(v.ram_gb),
    storageGb: v.storage_gb === null ? null : Number(v.storage_gb),
    colour: (v.colour as string | null) ?? null,
    processor: (v.processor as string | null) ?? null,
    gpu: (v.gpu as string | null) ?? null,
    connectivity: (v.connectivity as string | null) ?? null,
    caseSizeMm: v.case_size_mm === null ? null : Number(v.case_size_mm),
    marketCode: (v.market_code as string | null) ?? null,
    isVerified: v.verification_status === "verified",
    statusText: String(v.verification_status).replace(/_/g, " "),
    retiredAt: (v.retired_at as string | null) ?? null,
    listings: listingRows.rows
      .filter((l) => String(l.variant_id) === String(v.id))
      .map((l) => ({
        id: String(l.id),
        retailerId: String(l.retailer_id),
        retailerName: String(l.retailer_name),
        productUrl: String(l.product_url),
        retailerSku: (l.retailer_sku as string | null) ?? null,
        linkStatus: String(l.link_status),
        checkedOn: (l.checked_on as string | null) ?? null,
      })),
    prices: priceRows.rows
      .filter((pr) => String(pr.variant_id) === String(v.id))
      .map((pr) => ({
        id: String(pr.id),
        retailerId: (pr.retailer_id as string | null) ?? null,
        amount: String(pr.amount),
        observedOn: String(pr.observed_on),
        sourceTitle: String(pr.source_title),
        sourceUrl: String(pr.source_url),
      })),
  }));

  return {
    product: {
      id: String(p.id),
      slug: String(p.slug),
      name: String(p.name),
      model: String(p.model),
      overview: String(p.overview),
      brandId: String(p.brand_id),
      brandName: String(p.brand_name),
      categoryId: String(p.category_id),
      categoryName: String(p.category_name),
      status: String(p.status),
      launchedOn: String(p.launched_on),
      announcedOn: (p.announced_on as string | null) ?? null,
      releaseRegion: (p.release_region as string | null) ?? null,
      publicationStatus: String(p.publication_status),
      sourceName: String(p.source_name),
      sourceUrl: (p.source_url as string | null) ?? null,
    },
    variants,
    retailers: retailerRows.rows.map((r) => ({ id: String(r.id), name: String(r.name), homepage: String(r.homepage) })),
  };
}

/** Returns the product's own categoryId, needed to apply category rules to variants. */
export async function categoryOfProduct(db: Queryable, productId: string): Promise<string | null> {
  const { rows } = await db.query<{ category_id: string }>("select category_id from public.products where id = $1", [productId]);
  return rows[0]?.category_id ?? null;
}

export async function updateProductCore(db: Queryable, productId: string, input: ProductInput): Promise<boolean> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `update public.products
          set name = $2, model = $3, overview = $4, status = $5, launched_on = $6, announced_on = $7,
              release_region = $8, publication_status = $9, updated_at = now()
        where id = $1
        returning id`,
      [productId, input.name, input.model, input.overview, input.status, input.launchedOn, input.announcedOn, input.releaseRegion, input.publicationStatus]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

export interface NewProductInput extends ProductInput {
  slug: string;
  brandId: string;
  categoryId: string;
  sourceName: string;
  sourceUrl: string;
}

export async function createProduct(db: Queryable, input: NewProductInput, today: string): Promise<string> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.products
         (legacy_id, slug, brand_id, category_id, name, model, overview, status, launched_on, announced_on, release_region,
          source_name, source_url, data_compiled_on, publication_status, catalogue_position, updated_at)
       values ($1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
               (select coalesce(max(catalogue_position), -1) + 1 from public.products), now())
       returning id`,
      [
        input.slug, input.brandId, input.categoryId, input.name, input.model, input.overview, input.status,
        input.launchedOn, input.announcedOn, input.releaseRegion, input.sourceName, input.sourceUrl, today, input.publicationStatus,
      ]
    );
    return rows[0].id;
  } catch (error) {
    return translate(error);
  }
}

async function variantBelongsTo(db: Queryable, productId: string, variantId: string, requireLive: boolean): Promise<boolean> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.product_variants where id = $1 and product_id = $2${requireLive ? " and retired_at is null" : ""}`,
    [variantId, productId]
  );
  return rows.length === 1;
}

export async function createVariant(db: Queryable, productId: string, input: VariantInput): Promise<string> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.product_variants
         (product_id, position, label, configuration_key, ram_gb, storage_gb, colour, connectivity, processor, gpu,
          case_size_mm, attributes, identity_status, parse_status, verification_status, market_code, updated_at)
       values ($1, (select coalesce(max(position), -1) + 1 from public.product_variants where product_id = $1),
               $2, $3, $4, $5, $6, $7, $8, $9, $10, '{}'::jsonb, 'partial', 'unparsed', 'unverified', $11, now())
       returning id`,
      [productId, input.label, configurationKeyFor(input.label), input.ramGb, input.storageGb, input.colour,
        input.connectivity, input.processor, input.gpu, input.caseSizeMm, input.marketCode]
    );
    return rows[0].id;
  } catch (error) {
    return translate(error);
  }
}

export async function updateVariant(db: Queryable, productId: string, variantId: string, input: VariantInput): Promise<boolean> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `update public.product_variants
          set label = $3, configuration_key = $4, ram_gb = $5, storage_gb = $6, colour = $7, connectivity = $8,
              processor = $9, gpu = $10, case_size_mm = $11, market_code = $12, updated_at = now()
        where id = $1 and product_id = $2
        returning id`,
      [variantId, productId, input.label, configurationKeyFor(input.label), input.ramGb, input.storageGb, input.colour,
        input.connectivity, input.processor, input.gpu, input.caseSizeMm, input.marketCode]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

/** Retires a variant. Retired variants stay in the history, are hidden from the catalogue and cannot take new links or prices. */
export async function retireVariant(db: Queryable, productId: string, variantId: string): Promise<boolean> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `update public.product_variants set retired_at = now(), updated_at = now()
        where id = $1 and product_id = $2 and retired_at is null returning id`,
      [variantId, productId]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

export async function addListing(db: Queryable, productId: string, variantId: string, input: ListingInput): Promise<string> {
  if (!(await variantBelongsTo(db, productId, variantId, true))) {
    throw new CatalogueError("not_found", "That variant does not belong to this product, or it has been retired.");
  }
  try {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.variant_listings (variant_id, retailer_id, product_url, retailer_sku, link_status)
       values ($1, $2, $3, $4, $5) returning id`,
      [variantId, input.retailerId, input.productUrl, input.retailerSku, input.linkStatus]
    );
    return rows[0].id;
  } catch (error) {
    return translate(error);
  }
}

export async function updateListing(
  db: Queryable,
  productId: string,
  listingId: string,
  input: Pick<ListingInput, "productUrl" | "retailerSku" | "linkStatus">
): Promise<boolean> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `update public.variant_listings l
          set product_url = $3, retailer_sku = $4, link_status = $5
         from public.product_variants v
        where l.id = $1 and v.id = l.variant_id and v.product_id = $2
        returning l.id`,
      [listingId, productId, input.productUrl, input.retailerSku, input.linkStatus]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

export async function deleteListing(db: Queryable, productId: string, listingId: string): Promise<boolean> {
  try {
    const { rows } = await db.query<{ id: string }>(
      `delete from public.variant_listings l
        using public.product_variants v
        where l.id = $1 and v.id = l.variant_id and v.product_id = $2
        returning l.id`,
      [listingId, productId]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

/**
 * Records a verified price for an exact variant. A retailer can only be named if that retailer's link exists
 * for this same variant, so a price is never attached to a retailer that has no link for the configuration.
 */
export async function addPrice(db: Queryable, productId: string, variantId: string, input: PriceInput, region = "IN"): Promise<string> {
  if (!(await variantBelongsTo(db, productId, variantId, true))) {
    throw new CatalogueError("not_found", "That variant does not belong to this product, or it has been retired.");
  }
  if (input.retailerId) {
    const { rows } = await db.query<{ id: string }>(
      "select id from public.variant_listings where variant_id = $1 and retailer_id = $2",
      [variantId, input.retailerId]
    );
    if (rows.length === 0) {
      throw new CatalogueError("validation", "Add a retailer link for this exact variant before recording a price for that retailer.");
    }
  }
  try {
    await db.query(
      "insert into public.sources (url, title) values ($1, $2) on conflict (url) do nothing",
      [input.sourceUrl, input.sourceTitle]
    );
    const { rows: sources } = await db.query<{ id: string }>("select id from public.sources where url = $1", [input.sourceUrl]);
    const { rows } = await db.query<{ id: string }>(
      `insert into public.prices
         (product_id, variant_id, retailer_id, region, currency, amount, price_status, observed_on, source_id)
       values ($1, $2, $3, $4, 'INR', $5, 'verified', $6, $7)
       returning id`,
      [productId, variantId, input.retailerId, region, input.amount, input.observedOn, sources[0].id]
    );
    return rows[0].id;
  } catch (error) {
    return translate(error);
  }
}

export async function upsertRetailer(db: Queryable, input: { id: string; name: string; homepage: string }): Promise<void> {
  const homepage = validateProductUrl(input.homepage);
  if (!homepage.ok) throw new CatalogueError("validation", homepage.error);
  try {
    await db.query(
      `insert into public.retailers (id, name, homepage) values ($1, $2, $3)
       on conflict (id) do update set name = excluded.name, homepage = excluded.homepage`,
      [input.id, input.name, homepage.value]
    );
  } catch (error) {
    return translate(error);
  }
}

/**
 * Replaces a product's specification values for the fields given. A null value removes the stored value, which
 * means "unknown". Type and category rules are enforced by the database, and a refusal is reported as a safe error.
 */
export async function setProductSpecs(
  db: Queryable,
  productId: string,
  categoryId: string,
  values: Record<string, number | string | boolean | null>
): Promise<void> {
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === null) {
        await db.query("delete from public.product_specs where product_id = $1 and spec_key = $2", [productId, key]);
        continue;
      }
      const isNumber = typeof value === "number";
      const isBoolean = typeof value === "boolean";
      await db.query(
        `insert into public.product_specs (product_id, category_id, spec_key, value_number, value_text, value_boolean)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (product_id, spec_key) do update
           set value_number = excluded.value_number, value_text = excluded.value_text, value_boolean = excluded.value_boolean`,
        [
          productId,
          categoryId,
          key,
          isNumber ? value : null,
          !isNumber && !isBoolean ? value : null,
          isBoolean ? value : null,
        ]
      );
    }
  } catch (error) {
    return translate(error);
  }
}

/** Reads a product's stored specification values as plain JSON values. Unknown fields are simply absent. */
export async function getProductSpecs(db: Queryable, productId: string): Promise<Record<string, number | string | boolean>> {
  const { rows } = await db.query<{ spec_key: string; value_number: string | null; value_text: string | null; value_boolean: boolean | null }>(
    "select spec_key, value_number, value_text, value_boolean from public.product_specs where product_id = $1",
    [productId]
  );
  const out: Record<string, number | string | boolean> = {};
  for (const r of rows) {
    if (r.value_number !== null) out[r.spec_key] = Number(r.value_number);
    else if (r.value_text !== null) out[r.spec_key] = r.value_text;
    else if (r.value_boolean !== null) out[r.spec_key] = r.value_boolean;
  }
  return out;
}

/**
 * Creates an unpublished copy of a product to use as a starting template. Copies the descriptive fields, the
 * specifications and the live variants. Retailer links and prices are NOT copied: they belong to the exact
 * variant they were sourced for, and a copy must not inherit them. The copy is always a draft.
 */
export async function duplicateProduct(
  db: Queryable,
  sourceId: string,
  input: { slug: string; name: string; model: string },
  today: string
): Promise<string | null> {
  const detail = await getCatalogueProduct(db, sourceId);
  if (!detail) return null;
  const specs = await getProductSpecs(db, sourceId);
  const p = detail.product;
  if (!p.sourceUrl) throw new CatalogueError("validation", "This product has no source link, so it cannot be copied until a source is added.");
  const newId = await createProduct(
    db,
    {
      slug: input.slug,
      brandId: p.brandId,
      categoryId: p.categoryId,
      name: input.name,
      model: input.model,
      overview: p.overview,
      status: "unknown",
      launchedOn: p.launchedOn,
      announcedOn: p.announcedOn,
      releaseRegion: p.releaseRegion,
      publicationStatus: "draft",
      sourceName: `Template copied from ${p.name}. Verify every field before publishing.`,
      sourceUrl: p.sourceUrl,
    },
    today
  );
  for (const v of detail.variants.filter((x) => !x.retiredAt)) {
    await createVariant(db, newId, {
      label: v.label,
      ramGb: v.ramGb,
      storageGb: v.storageGb,
      colour: v.colour,
      processor: v.processor,
      gpu: v.gpu,
      connectivity: v.connectivity,
      caseSizeMm: v.caseSizeMm,
      marketCode: v.marketCode,
    });
  }
  if (Object.keys(specs).length > 0) {
    await setProductSpecs(db, newId, p.categoryId, specs);
  }
  return newId;
}

export interface AdminProductSource {
  position: number;
  sourceId: string;
  url: string;
  title: string;
  sourceType: string | null;
  covers: string;
  checkedOn: string;
  fields: string[];
  notes: string | null;
  removedAt: string | null;
}

/** Every source association for a product, including removed ones (kept for history), in position order. */
export async function listProductSources(db: Queryable, productId: string): Promise<AdminProductSource[]> {
  const { rows } = await db.query<Record<string, unknown>>(
    `select ps.position, s.id as source_id, s.url, s.title, s.source_type, ps.covers,
            to_char(ps.checked_on, 'YYYY-MM-DD') as checked_on, ps.fields, ps.notes, ps.removed_at
       from public.product_sources ps join public.sources s on s.id = ps.source_id
      where ps.product_id = $1
      order by ps.position`,
    [productId]
  );
  return rows.map((r) => ({
    position: Number(r.position),
    sourceId: String(r.source_id),
    url: String(r.url),
    title: String(r.title),
    sourceType: r.source_type === null ? null : String(r.source_type),
    covers: String(r.covers),
    checkedOn: String(r.checked_on),
    fields: (r.fields as string[] | null) ?? [],
    notes: r.notes === null ? null : String(r.notes),
    removedAt: r.removed_at === null ? null : String(r.removed_at),
  }));
}

/**
 * Adds a source to a product. A URL that is already recorded is reused, never duplicated, and its title must match
 * what is stored. An unclassified existing source may be given its type once; a classified one keeps its type.
 */
export async function addProductSource(
  db: Queryable,
  productId: string,
  input: { url: string; title: string; sourceType: string; fields: string[]; checkedOn: string; notes: string | null },
  fieldLabels: (key: string) => string
): Promise<number> {
  try {
    const existing = await db.query<{ id: string; title: string; source_type: string | null }>(
      "select id, title, source_type from public.sources where url = $1",
      [input.url]
    );
    let sourceId: string;
    if (existing.rows.length === 0) {
      const inserted = await db.query<{ id: string }>(
        "insert into public.sources (url, title, source_type) values ($1, $2, $3) returning id",
        [input.url, input.title, input.sourceType]
      );
      sourceId = inserted.rows[0].id;
    } else {
      const row = existing.rows[0];
      if (row.title !== input.title) {
        throw new CatalogueError("conflict", `This link is already recorded as "${row.title}". Use that name.`);
      }
      if (row.source_type === null) {
        await db.query("update public.sources set source_type = $2 where id = $1 and source_type is null", [row.id, input.sourceType]);
      } else if (row.source_type !== input.sourceType) {
        throw new CatalogueError("conflict", `This link is already recorded as a ${row.source_type.replace(/_/g, " ")} source.`);
      }
      sourceId = row.id;
    }

    const active = await db.query<{ n: number }>(
      "select count(*)::int as n from public.product_sources where product_id = $1 and source_id = $2 and removed_at is null",
      [productId, sourceId]
    );
    if (active.rows[0].n > 0) throw new CatalogueError("conflict", "This source is already attached to the product.");

    const covers = input.fields.map((f) => fieldLabels(f)).join(", ");
    const { rows } = await db.query<{ position: number }>(
      `insert into public.product_sources (product_id, position, source_id, covers, checked_on, fields, notes)
       values ($1, (select coalesce(max(position), -1) + 1 from public.product_sources where product_id = $1), $2, $3, $4, $5, $6)
       returning position`,
      [productId, sourceId, covers, input.checkedOn, input.fields, input.notes]
    );
    return rows[0].position;
  } catch (error) {
    return translate(error);
  }
}

/** Changes which fields a source supports, its date or its note. The link and the source name are not changed here. */
export async function updateProductSource(
  db: Queryable,
  productId: string,
  position: number,
  input: { fields: string[]; checkedOn: string; notes: string | null },
  fieldLabels: (key: string) => string
): Promise<boolean> {
  try {
    const covers = input.fields.map((f) => fieldLabels(f)).join(", ");
    const { rows } = await db.query<{ position: number }>(
      `update public.product_sources
          set fields = $3, checked_on = $4, notes = $5, covers = $6
        where product_id = $1 and position = $2 and removed_at is null
        returning position`,
      [productId, position, input.fields, input.checkedOn, input.notes, covers]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}

/** Removes a source from a product. The association is kept with a timestamp, so the history is not lost. */
export async function removeProductSource(db: Queryable, productId: string, position: number): Promise<boolean> {
  try {
    const { rows } = await db.query<{ position: number }>(
      `update public.product_sources set removed_at = now()
        where product_id = $1 and position = $2 and removed_at is null
        returning position`,
      [productId, position]
    );
    return rows.length === 1;
  } catch (error) {
    return translate(error);
  }
}
