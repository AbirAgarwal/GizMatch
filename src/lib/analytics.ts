/**
 * Validation for anonymous analytics events. The API route applies these rules, so the database never
 * receives a value the route did not accept. Pure: safe in the browser and on the server.
 */
export const ANALYTICS_EVENT_TYPES = [
  "page_view",
  "category_view",
  "product_view",
  "search",
  "compare_add",
  "wishlist_add",
  "recommendation_completed",
  "retailer_click",
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];
export const ANALYTICS_DEVICES = ["mobile", "tablet", "desktop", "unknown"] as const;
export type AnalyticsDevice = (typeof ANALYTICS_DEVICES)[number];

export interface AnalyticsEventInput {
  sessionId: string; // random per browser tab, cleared when the tab closes
  visitorId: string | null; // random per browser, reset when the visitor clears storage or opts out; keyed on the server
  eventType: AnalyticsEventType;
  path: string;
  categorySlug: string | null;
  productSlug: string | null;
  retailerSlug: string | null;
  searchQuery: string | null;
  resultCount: number | null;
  device: AnalyticsDevice;
}

const UUID = /^[a-f0-9-]{36}$/;
const SLUG = /^[a-z0-9-]+$/;
const QUERY_CHARS = /^[a-z0-9 .+\-]+$/;

/** Normalises a search term. Returns null if it is empty, too long, or contains characters outside a product-name alphabet. */
export function normaliseSearchQuery(raw: string): string | null {
  const term = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (term.length < 1 || term.length > 60 || !QUERY_CHARS.test(term)) return null;
  if (/\d{6,}/.test(term.replace(/\s/g, ""))) return null;
  return term;
}

export function validateAnalyticsEvent(body: unknown): AnalyticsEventInput | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;

  if (typeof b.sessionId !== "string" || !UUID.test(b.sessionId)) return null;
  let visitorId: string | null = null;
  if (b.visitorId !== undefined && b.visitorId !== null) {
    if (typeof b.visitorId !== "string" || !UUID.test(b.visitorId)) return null;
    visitorId = b.visitorId;
  }
  if (typeof b.eventType !== "string" || !(ANALYTICS_EVENT_TYPES as readonly string[]).includes(b.eventType)) return null;
  const eventType = b.eventType as AnalyticsEventType;

  // Paths are stored without query strings or fragments, so no search terms or tokens are recorded through the path.
  if (typeof b.path !== "string" || b.path.length < 1 || b.path.length > 200 || !b.path.startsWith("/")) return null;
  if (/[?#]/.test(b.path) || /[\u0000-\u001f]/.test(b.path)) return null;

  const slug = (value: unknown, max: number): string | null => {
    if (typeof value !== "string" || value === "") return null;
    return value.length <= max && SLUG.test(value) ? value : null;
  };
  const rawCategory = b.categorySlug;
  const rawProduct = b.productSlug;
  const rawRetailer = b.retailerSlug;
  if (rawCategory !== undefined && rawCategory !== null && rawCategory !== "" && slug(rawCategory, 60) === null) return null;
  if (rawProduct !== undefined && rawProduct !== null && rawProduct !== "" && slug(rawProduct, 120) === null) return null;
  if (rawRetailer !== undefined && rawRetailer !== null && rawRetailer !== "" && slug(rawRetailer, 60) === null) return null;
  const categorySlug = slug(rawCategory, 60);
  const productSlug = slug(rawProduct, 120);
  const retailerSlug = slug(rawRetailer, 60);

  let searchQuery: string | null = null;
  let resultCount: number | null = null;
  if (eventType === "search") {
    if (typeof b.resultCount !== "number" || !Number.isInteger(b.resultCount) || b.resultCount < 0 || b.resultCount > 10000) return null;
    resultCount = b.resultCount;
    // The search term is kept only when it found something. Searches with no results count without their text.
    if (typeof b.searchQuery === "string" && resultCount > 0) searchQuery = normaliseSearchQuery(b.searchQuery);
  }

  if (eventType === "category_view" && !categorySlug) return null;
  if ((eventType === "product_view" || eventType === "compare_add" || eventType === "wishlist_add") && !productSlug) return null;
  if (eventType === "retailer_click" && (!productSlug || !retailerSlug)) return null;

  const device = typeof b.device === "string" && (ANALYTICS_DEVICES as readonly string[]).includes(b.device)
    ? (b.device as AnalyticsDevice)
    : "unknown";

  return {
    sessionId: b.sessionId,
    visitorId,
    eventType,
    path: b.path,
    categorySlug,
    productSlug,
    retailerSlug,
    searchQuery,
    resultCount,
    device,
  };
}
