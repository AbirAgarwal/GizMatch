/**
 * Catalogue model: loads the JSON catalogue, validates it strictly, and converts each
 * record into the rows that the database stores. Also defines the canonical product
 * shape the website uses, so the JSON path and the database path produce identical data.
 *
 * Nothing here invents a value. Missing data stays missing (null), and any record that
 * breaks a rule stops the import with a message that names the record.
 */
import fs from "node:fs";
import path from "node:path";
import type { Brand, Category, Product, ProductImage, Retailer } from "../../src/types";
import { PHONE_PRODUCTS } from "../../src/data/phones";
import { CATEGORY_CONFIG } from "../../src/lib/catalog";

const SOURCE_TYPES = ["manufacturer", "official_announcement", "independent_publication"];

export interface SourceCatalog {
  brands: Brand[];
  categories: Category[];
  retailers: Retailer[];
  /** Products in the order the website has always used. */
  products: Product[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9-]+$/;
const SPEC_KEY = /^[a-z][a-z0-9_]*$/;
const PRICE_STATUSES = ["verified", "estimated", "sample", "unavailable"] as const;

export class CatalogValidationError extends Error {}

function fail(message: string): never {
  throw new CatalogValidationError(message);
}

function readJson<T>(root: string, relativePath: string): T {
  const raw = fs.readFileSync(path.join(root, relativePath), "utf8");
  // Several product files were saved with a byte-order mark; JSON.parse rejects it.
  return JSON.parse(raw.replace(/^﻿/, "")) as T;
}

/** Loads the catalogue exactly as the website concatenates it at runtime. */
export function loadSourceCatalog(root = process.cwd()): SourceCatalog {
  const products = [
    ...readJson<Product[]>(root, "src/data/products/smartphones.json"),
    ...readJson<Product[]>(root, "src/data/products/laptops.json"),
    ...readJson<Product[]>(root, "src/data/products/tablets.json"),
    ...readJson<Product[]>(root, "src/data/products/smartwatches.json"),
    ...readJson<Product[]>(root, "src/data/products/audio.json"),
    ...readJson<Product[]>(root, "src/data/products/gaming.json"),
    ...readJson<Product[]>(root, "src/data/products/accessories.json"),
    ...PHONE_PRODUCTS,
  ];
  return {
    brands: readJson<Brand[]>(root, "src/data/brands.json"),
    categories: readJson<Category[]>(root, "src/data/categories.json"),
    retailers: readJson<Retailer[]>(root, "src/data/retailers.json"),
    products,
  };
}

/**
 * The canonical website shape for one record. Missing optional fields become null or an
 * empty list, matching how the website already reads them. Images are not carried over from the
 * JSON: the unlicensed legacy collection was removed, and only approved images are ever published.
 */
export function toCanonicalProduct(p: Product): Product {
  const priceStatus = p.priceStatus ?? "sample"; // records without a status are sample prices
  const images: ProductImage[] = [];
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    brandId: p.brandId,
    categoryId: p.categoryId,
    model: p.model,
    keywords: p.keywords ?? [],
    overview: p.overview,
    keyFeatures: p.keyFeatures ?? [],
    pros: p.pros ?? [],
    cons: p.cons ?? [],
    startingPriceINR: p.startingPriceINR ?? null,
    priceStatus,
    variants: p.variants ?? [],
    launchedOn: p.launchedOn,
    announcedOn: p.announcedOn ?? null,
    releaseRegion: p.releaseRegion ?? null,
    popularityRank: p.popularityRank ?? null,
    verifiedRating: p.verifiedRating ?? null,
    status: p.status,
    specs: p.specs ?? {},
    retailerIds: p.retailerIds ?? [],
    retailerRatings: p.retailerRatings ?? [],
    qualityRatings: p.qualityRatings ?? [],
    sources: p.sources ?? [],
    images,
    source: { name: p.source.name, url: p.source.url ?? null },
    dataCompiledOn: p.dataCompiledOn,
  };
}

export type SpecKind = "number" | "text" | "boolean";

export interface SpecDefinitionRow {
  categoryId: string;
  specKey: string;
  label: string;
  valueType: SpecKind;
  unit: string | null;
  groupTitle: string;
}

export interface ValidatedCatalog {
  source: SourceCatalog;
  canonical: Product[];
  specDefinitions: SpecDefinitionRow[];
  sourceRecords: { url: string; title: string; sourceType: string | null }[];
}

function specKindOf(value: unknown): SpecKind | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return "number";
  if (typeof value === "string") return "text";
  if (typeof value === "boolean") return "boolean";
  return fail(`unsupported spec value ${JSON.stringify(value)}`);
}

/** Validates the whole catalogue. Throws on the first broken rule, naming the record. */
export function validateCatalog(source: SourceCatalog): ValidatedCatalog {
  const brandIds = new Set(source.brands.map((b) => b.id));
  const categoryIds = new Set(source.categories.map((c) => c.id));
  const retailerIds = new Set(source.retailers.map((r) => r.id));

  for (const b of source.brands) {
    if (!SLUG.test(b.id)) fail(`brand id "${b.id}" is not a slug`);
    if (!b.website.startsWith("https://")) fail(`brand ${b.id} website must be https`);
  }
  for (const c of source.categories) {
    if (!SLUG.test(c.id)) fail(`category id "${c.id}" is not a slug`);
    if (!CATEGORY_CONFIG[c.id as keyof typeof CATEGORY_CONFIG]) fail(`category ${c.id} has no spec configuration`);
  }
  for (const r of source.retailers) {
    if (!SLUG.test(r.id)) fail(`retailer id "${r.id}" is not a slug`);
    if (!r.homepage.startsWith("https://")) fail(`retailer ${r.id} homepage must be https`);
  }

  const ids = new Set<string>();
  const slugs = new Set<string>();
  const brandModels = new Set<string>();
  const sourceTitles = new Map<string, string>();
  const sourceTypes = new Map<string, string | null>();
  const specKinds = new Map<string, SpecKind>(); // key: category|spec
  const canonical: Product[] = [];

  for (const p of source.products) {
    const where = `product "${p.id}"`;
    if (!SLUG.test(p.id)) fail(`${where}: id is not a slug`);
    if (!SLUG.test(p.slug)) fail(`${where}: slug "${p.slug}" is not a slug`);
    if (ids.has(p.id)) fail(`${where}: duplicate id`);
    if (slugs.has(p.slug)) fail(`${where}: duplicate slug "${p.slug}"`);
    ids.add(p.id);
    slugs.add(p.slug);

    if (!brandIds.has(p.brandId)) fail(`${where}: unknown brand "${p.brandId}"`);
    if (!categoryIds.has(p.categoryId)) fail(`${where}: unknown category "${p.categoryId}"`);
    const brandModel = `${p.brandId}|${p.model.toLowerCase()}`;
    if (brandModels.has(brandModel)) fail(`${where}: duplicate brand and model "${p.model}"`);
    brandModels.add(brandModel);

    if (!DATE.test(p.launchedOn)) fail(`${where}: launchedOn must be YYYY-MM-DD`);
    if (!DATE.test(p.dataCompiledOn)) fail(`${where}: dataCompiledOn must be YYYY-MM-DD`);
    if (p.announcedOn && !DATE.test(p.announcedOn)) fail(`${where}: announcedOn must be YYYY-MM-DD`);
    if (!["current", "discontinued", "unknown"].includes(p.status)) fail(`${where}: invalid status`);

    const priceStatus = p.priceStatus ?? "sample";
    if (!(PRICE_STATUSES as readonly string[]).includes(priceStatus)) fail(`${where}: invalid priceStatus`);
    const price = p.startingPriceINR ?? null;
    if (price !== null && (!Number.isFinite(price) || price <= 0)) fail(`${where}: price must be positive`);
    if (priceStatus === "unavailable" && price !== null) fail(`${where}: unavailable price must be null`);
    if (priceStatus !== "unavailable" && price === null) fail(`${where}: ${priceStatus} price is missing`);

    for (const v of p.variants ?? []) {
      if (!v.label) fail(`${where}: variant without label`);
      // A variant price is null when no verified price exists (status unavailable). Any price present must be valid.
      if (v.priceINR === null) {
        if (priceStatus !== "unavailable") fail(`${where}: variant "${v.label}" price missing for status ${priceStatus}`);
      } else {
        if (!Number.isFinite(v.priceINR) || v.priceINR <= 0) fail(`${where}: variant "${v.label}" price invalid`);
        if (priceStatus === "unavailable") fail(`${where}: variant "${v.label}" has a price but status is unavailable`);
      }
    }
    if (p.popularityRank !== undefined && p.popularityRank !== null && (!Number.isInteger(p.popularityRank) || p.popularityRank < 1)) {
      fail(`${where}: popularityRank must be a positive integer`);
    }

    for (const list of [p.keywords, p.keyFeatures, p.pros, p.cons]) {
      if (list !== undefined && (!Array.isArray(list) || list.some((x) => typeof x !== "string"))) {
        fail(`${where}: text lists must contain only strings`);
      }
    }

    if (!p.source || !p.source.name) fail(`${where}: source name is required`);
    if (p.source.url !== null && p.source.url !== undefined && !p.source.url.startsWith("https://")) {
      fail(`${where}: source url must be https`);
    }

    for (const id of p.retailerIds ?? []) {
      if (!retailerIds.has(id)) fail(`${where}: unknown retailer "${id}"`);
    }
    for (const rating of p.retailerRatings ?? []) {
      if (!(p.retailerIds ?? []).includes(rating.retailerId)) {
        fail(`${where}: rating for retailer "${rating.retailerId}" that is not in retailerIds`);
      }
      if (rating.score === null || !(rating.score >= 0 && rating.score <= 5)) fail(`${where}: rating score out of range`);
      if (rating.reviewCount === null || !Number.isInteger(rating.reviewCount) || rating.reviewCount < 0) fail(`${where}: reviewCount invalid`);
      if (!rating.productUrl.startsWith("https://")) fail(`${where}: rating productUrl must be https`);
      if (!DATE.test(rating.lastVerified)) fail(`${where}: lastVerified must be YYYY-MM-DD`);
    }
    if (p.verifiedRating !== undefined && p.verifiedRating !== null) {
      fail(`${where}: verifiedRating is not supported by the database yet; add it to the schema first`);
    }

    for (const s of p.sources ?? []) {
      if (!s.url.startsWith("https://")) fail(`${where}: source url must be https`);
      if (!DATE.test(s.checkedOn)) fail(`${where}: source checkedOn must be YYYY-MM-DD`);
      const known = sourceTitles.get(s.url);
      if (known !== undefined && known !== s.title) fail(`source ${s.url} has two titles`);
      sourceTitles.set(s.url, s.title);
      const st = (s as { sourceType?: string | null }).sourceType ?? null;
      if (st !== null && !SOURCE_TYPES.includes(st)) fail(`${where}: source type "${st}" is not one of ${SOURCE_TYPES.join(", ")}`);
      if (sourceTypes.has(s.url) && sourceTypes.get(s.url) !== st) fail(`source ${s.url} has two source types`);
      sourceTypes.set(s.url, st);
    }

    for (const [key, value] of Object.entries(p.specs ?? {})) {
      if (!SPEC_KEY.test(key)) fail(`${where}: spec key "${key}" is not valid`);
      const kind = specKindOf(value);
      const slot = `${p.categoryId}|${key}`;
      if (kind === null) continue; // an explicit unknown value still needs a definition, checked below
      const known = specKinds.get(slot);
      if (known !== undefined && known !== kind) fail(`${where}: spec "${key}" mixes ${known} and ${kind} values`);
      specKinds.set(slot, kind);
    }

    canonical.push(toCanonicalProduct(p));
  }

  // Every spec needs a declared type. A key that is null everywhere in its category has none.
  const specDefinitions: SpecDefinitionRow[] = [];
  const seenDefinition = new Set<string>();
  for (const p of source.products) {
    for (const key of Object.keys(p.specs ?? {})) {
      const slot = `${p.categoryId}|${key}`;
      if (seenDefinition.has(slot)) continue;
      seenDefinition.add(slot);
      const kind = specKinds.get(slot);
      if (!kind) fail(`spec "${key}" in ${p.categoryId} has no non-null value, so its type is unknown`);
      const config = CATEGORY_CONFIG[p.categoryId as keyof typeof CATEGORY_CONFIG];
      let label = key;
      let unit: string | null = null;
      let groupTitle = "Other";
      for (const group of config.specGroups) {
        const field = group.fields.find((f) => f.key === key);
        if (field) {
          label = field.label;
          unit = field.unit ?? null;
          groupTitle = group.title;
          break;
        }
      }
      specDefinitions.push({ categoryId: p.categoryId, specKey: key, label, valueType: kind, unit, groupTitle });
    }
  }

  return {
    source,
    canonical,
    specDefinitions,
    sourceRecords: [...sourceTitles].map(([url, title]) => ({ url, title, sourceType: sourceTypes.get(url) ?? null })),
  };
}

/**
 * GizMatch lists only products officially launched on or after this date. Products launched
 * earlier are archived in the database (see the archive migration) and are left out of the
 * canonical list, so the import, the parity check and the JSON fallback all agree with it.
 */
export const MIN_LAUNCH_DATE = "2022-01-01";

export function isLaunchEligible(product: { launchedOn: string }): boolean {
  return product.launchedOn >= MIN_LAUNCH_DATE;
}

/** Loads and validates the catalogue in one call. Products launched before MIN_LAUNCH_DATE are excluded. */
export function loadValidatedCatalog(root = process.cwd()): ValidatedCatalog {
  const validated = validateCatalog(loadSourceCatalog(root));
  return { ...validated, canonical: validated.canonical.filter(isLaunchEligible) };
}
