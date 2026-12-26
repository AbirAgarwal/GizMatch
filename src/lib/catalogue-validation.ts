/**
 * Validation for catalogue administration. Pure: no database, no framework.
 *
 * These rules run on the server before any write. The database enforces the same invariants where it can
 * (see migrations 20261223000000 and 20261228000000); these checks give the administrator a clear message first.
 */

export const PUBLICATION_STATUSES = ["draft", "published", "archived"] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];
export const PRODUCT_STATUSES = ["current", "discontinued", "unknown"] as const;
export const LINK_STATUSES = ["unverified", "checked", "broken", "removed"] as const;
export const PRICE_STATUSES_FOR_ADMIN = ["verified"] as const;

/** Products must have launched on or after this date to be published. */
export const LAUNCH_WINDOW_START = "2022-01-01";

/** Categories whose variants must state RAM and storage, because those define the purchasable configuration. */
const CONFIGURATION_REQUIRED_CATEGORIES = new Set(["smartphones", "laptops", "tablets"]);

/** Query-string parameters that mark an affiliate or referral link. GizMatch refuses these outright. */
const AFFILIATE_PARAMS = [
  "affid", "affiliate", "affiliate_id", "aff_id", "aff", "tag", "irclickid", "clickid", "cmpid", "linkcode", "ascsubtag", "partner", "partner_id",
];

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SLUG = /^[a-z0-9-]+$/;
const MARKET = /^[A-Z]{2}$/;

/** Parses YYYY-MM-DD and rejects dates that do not exist (for example 2026-02-30). */
export function parseIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return value;
}

/**
 * The configuration key that identifies a variant within its product. It matches the key the importer computes
 * from the label, so an administrator-created variant and an imported one cannot both describe the same label.
 */
export function configurationKeyFor(label: string): string {
  return `label:${label.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

function text(value: unknown, field: string, min: number, max: number, required = true): Result<string | null> {
  if (value === undefined || value === null || value === "") {
    return required ? fail(`${field} is required.`) : ok(null);
  }
  if (typeof value !== "string") return fail(`${field} must be text.`);
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < min) return fail(`${field} must be at least ${min} characters.`);
  if (trimmed.length > max) return fail(`${field} must be ${max} characters or fewer.`);
  return ok(trimmed);
}

function optionalInt(value: unknown, field: string, min: number, max: number): Result<number | null> {
  if (value === undefined || value === null || value === "") return ok(null);
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    return fail(`${field} must be a whole number from ${min} to ${max}.`);
  }
  return ok(n);
}

export interface ProductInput {
  name: string;
  model: string;
  overview: string;
  status: (typeof PRODUCT_STATUSES)[number];
  launchedOn: string;
  announcedOn: string | null;
  releaseRegion: string | null;
  publicationStatus: PublicationStatus;
}

/** Validates a product's descriptive fields. Publishing a product also checks the launch window. */
export function validateProduct(input: Record<string, unknown>): Result<ProductInput> {
  const name = text(input.name, "Name", 2, 120);
  if (!name.ok) return name as Result<never>;
  const model = text(input.model, "Model", 1, 120);
  if (!model.ok) return model as Result<never>;
  const overview = text(input.overview, "Overview", 10, 2000);
  if (!overview.ok) return overview as Result<never>;
  const region = text(input.releaseRegion, "Release region", 2, 60, false);
  if (!region.ok) return region as Result<never>;

  if (!(PRODUCT_STATUSES as readonly string[]).includes(String(input.status))) return fail("Status is not recognised.");
  if (!(PUBLICATION_STATUSES as readonly string[]).includes(String(input.publicationStatus))) {
    return fail("Publication status is not recognised.");
  }
  const launchedOn = parseIsoDate(input.launchedOn);
  if (!launchedOn) return fail("Launch date must be a real date in YYYY-MM-DD form.");
  const announcedOn = input.announcedOn === undefined || input.announcedOn === null || input.announcedOn === ""
    ? null
    : parseIsoDate(input.announcedOn);
  if (input.announcedOn && !announcedOn) return fail("Announcement date must be a real date in YYYY-MM-DD form.");

  const publicationStatus = input.publicationStatus as PublicationStatus;
  if (publicationStatus === "published" && launchedOn < LAUNCH_WINDOW_START) {
    return fail(`Only products launched on or after ${LAUNCH_WINDOW_START} can be published.`);
  }

  return ok({
    name: name.value as string,
    model: model.value as string,
    overview: overview.value as string,
    status: input.status as ProductInput["status"],
    launchedOn,
    announcedOn,
    releaseRegion: region.value,
    publicationStatus,
  });
}

export interface VariantInput {
  label: string;
  ramGb: number | null;
  storageGb: number | null;
  colour: string | null;
  processor: string | null;
  gpu: string | null;
  connectivity: string | null;
  caseSizeMm: number | null;
  marketCode: string | null;
}

/**
 * Validates one exact purchasable configuration. A label alone is not enough for a phone, laptop or tablet:
 * RAM and storage must be stated, because they are what distinguishes one purchasable variant from another.
 */
export function validateVariant(input: Record<string, unknown>, categoryId: string): Result<VariantInput> {
  const label = text(input.label, "Variant label", 1, 80);
  if (!label.ok) return label as Result<never>;
  const ramGb = optionalInt(input.ramGb, "RAM", 1, 512);
  if (!ramGb.ok) return ramGb as Result<never>;
  const storageGb = optionalInt(input.storageGb, "Storage", 1, 16384);
  if (!storageGb.ok) return storageGb as Result<never>;
  const colour = text(input.colour, "Colour", 1, 40, false);
  if (!colour.ok) return colour as Result<never>;
  const processor = text(input.processor, "Processor", 1, 120, false);
  if (!processor.ok) return processor as Result<never>;
  const gpu = text(input.gpu, "GPU", 1, 120, false);
  if (!gpu.ok) return gpu as Result<never>;
  const connectivity = text(input.connectivity, "Connectivity", 1, 120, false);
  if (!connectivity.ok) return connectivity as Result<never>;

  let caseSizeMm: number | null = null;
  if (input.caseSizeMm !== undefined && input.caseSizeMm !== null && input.caseSizeMm !== "") {
    const n = Number(input.caseSizeMm);
    if (!Number.isFinite(n) || n <= 0 || n > 200) return fail("Case size must be a number of millimetres from 1 to 200.");
    caseSizeMm = Math.round(n * 10) / 10;
  }

  let marketCode: string | null = null;
  if (input.marketCode !== undefined && input.marketCode !== null && input.marketCode !== "") {
    if (typeof input.marketCode !== "string" || !MARKET.test(input.marketCode)) return fail("Market code must be two capital letters, for example IN.");
    marketCode = input.marketCode;
  }

  if (CONFIGURATION_REQUIRED_CATEGORIES.has(categoryId) && (ramGb.value === null || storageGb.value === null)) {
    return fail("RAM and storage must both be stated for this category, because they define the purchasable configuration.");
  }

  return ok({
    label: label.value as string,
    ramGb: ramGb.value,
    storageGb: storageGb.value,
    colour: colour.value,
    processor: processor.value,
    gpu: gpu.value,
    connectivity: connectivity.value,
    caseSizeMm,
    marketCode,
  });
}

export interface ListingInput {
  retailerId: string;
  productUrl: string;
  retailerSku: string | null;
  linkStatus: (typeof LINK_STATUSES)[number];
}

/** A retailer link must be https, point at a product page, and carry no affiliate or referral parameters. */
export function validateProductUrl(value: unknown): Result<string> {
  if (typeof value !== "string" || value.length > 2000) return fail("Product link must be an address of 2000 characters or fewer.");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return fail("Product link must be a valid address.");
  }
  if (url.protocol !== "https:") return fail("Product link must start with https://.");
  if (url.username || url.password) return fail("Product link must not contain a username or password.");
  for (const key of url.searchParams.keys()) {
    if (AFFILIATE_PARAMS.includes(key.toLowerCase())) {
      return fail("Affiliate or referral parameters are not allowed in product links.");
    }
  }
  return ok(url.toString());
}

export function validateListing(input: Record<string, unknown>): Result<ListingInput> {
  if (typeof input.retailerId !== "string" || !SLUG.test(input.retailerId)) return fail("Retailer is not recognised.");
  const url = validateProductUrl(input.productUrl);
  if (!url.ok) return url as Result<never>;
  const sku = text(input.retailerSku, "Retailer product code", 1, 80, false);
  if (!sku.ok) return sku as Result<never>;
  const linkStatus = input.linkStatus === undefined ? "unverified" : input.linkStatus;
  if (!(LINK_STATUSES as readonly string[]).includes(String(linkStatus))) return fail("Link status is not recognised.");
  if (linkStatus === "checked") return fail("A link can only be marked checked through the verification process, not here.");
  return ok({
    retailerId: input.retailerId,
    productUrl: url.value,
    retailerSku: sku.value,
    linkStatus: linkStatus as ListingInput["linkStatus"],
  });
}

export interface PriceInput {
  amount: number;
  observedOn: string;
  sourceUrl: string;
  sourceTitle: string;
  retailerId: string | null;
}

/**
 * A price is recorded only with the date it was observed and a named source. The administrator cannot
 * record an estimate, a sample or an unverified figure.
 */
export function validatePrice(input: Record<string, unknown>, today: string): Result<PriceInput> {
  const amount = typeof input.amount === "string" ? Number(input.amount) : input.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return fail("Price must be a positive amount in rupees, up to 10,000,000.");
  }
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return fail("Price can have at most two decimal places.");
  const observedOn = parseIsoDate(input.observedOn);
  if (!observedOn) return fail("Date observed must be a real date in YYYY-MM-DD form.");
  if (observedOn > today) return fail("Date observed cannot be in the future.");
  const url = validateProductUrl(input.sourceUrl);
  if (!url.ok) return fail("Source link is required and must meet the same rules as product links.");
  const title = text(input.sourceTitle, "Source title", 3, 200);
  if (!title.ok) return title as Result<never>;
  let retailerId: string | null = null;
  if (input.retailerId !== undefined && input.retailerId !== null && input.retailerId !== "") {
    if (typeof input.retailerId !== "string" || !SLUG.test(input.retailerId)) return fail("Retailer is not recognised.");
    retailerId = input.retailerId;
  }
  return ok({ amount, observedOn, sourceUrl: url.value, sourceTitle: title.value as string, retailerId });
}
