/**
 * Validation for anonymous analytics events. The same rules run in the API route, so the database
 * never receives a value that the route did not accept.
 */
export const ANALYTICS_EVENT_TYPES = ["page_view", "category_view", "product_view"] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];
export const ANALYTICS_DEVICES = ["mobile", "tablet", "desktop", "unknown"] as const;
export type AnalyticsDevice = (typeof ANALYTICS_DEVICES)[number];

export interface AnalyticsEventInput {
  sessionId: string;
  eventType: AnalyticsEventType;
  path: string;
  categorySlug: string | null;
  productSlug: string | null;
  device: AnalyticsDevice;
}

const SESSION = /^[a-f0-9-]{36}$/;
const SLUG = /^[a-z0-9-]+$/;

export function validateAnalyticsEvent(body: unknown): AnalyticsEventInput | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;

  if (typeof b.sessionId !== "string" || !SESSION.test(b.sessionId)) return null;
  if (typeof b.eventType !== "string" || !(ANALYTICS_EVENT_TYPES as readonly string[]).includes(b.eventType)) return null;
  // Paths are stored without query strings or fragments, so no search terms or tokens are recorded.
  if (typeof b.path !== "string" || b.path.length < 1 || b.path.length > 200 || !b.path.startsWith("/")) return null;
  if (/[?#]/.test(b.path) || /[\u0000-\u001f]/.test(b.path)) return null;

  const categorySlug = typeof b.categorySlug === "string" && b.categorySlug !== "" ? b.categorySlug : null;
  const productSlug = typeof b.productSlug === "string" && b.productSlug !== "" ? b.productSlug : null;
  if (categorySlug && (categorySlug.length > 60 || !SLUG.test(categorySlug))) return null;
  if (productSlug && (productSlug.length > 120 || !SLUG.test(productSlug))) return null;

  const eventType = b.eventType as AnalyticsEventType;
  if (eventType === "product_view" && !productSlug) return null;
  if (eventType === "category_view" && !categorySlug) return null;

  const device = typeof b.device === "string" && (ANALYTICS_DEVICES as readonly string[]).includes(b.device)
    ? (b.device as AnalyticsDevice)
    : "unknown";

  return { sessionId: b.sessionId, eventType, path: b.path, categorySlug, productSlug, device };
}
