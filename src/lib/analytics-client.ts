import type { AnalyticsDevice, AnalyticsEventType } from "./analytics";

/** localStorage key. The value "off" disables anonymous analytics in this browser. */
export const ANALYTICS_OPT_OUT_KEY = "gizmatch:analytics";
/** localStorage key for the random visitor identifier used to count returning visitors. Removed on opt-out. */
export const VISITOR_KEY = "gizmatch:visitor";
const SESSION_KEY = "gizmatch:analytics-session";

export interface ClientEventPayload {
  eventType: AnalyticsEventType;
  path?: string;
  categorySlug?: string | null;
  productSlug?: string | null;
  retailerSlug?: string | null;
  searchQuery?: string | null;
  resultCount?: number | null;
}

/** Turns a pathname into one analytics event. Query strings are never part of the pathname. */
export function eventForPath(path: string, categoryIds: readonly string[]): Pick<ClientEventPayload, "eventType" | "path" | "categorySlug" | "productSlug"> {
  const clean = path.split(/[?#]/)[0] || "/";
  const segments = clean.split("/").filter(Boolean);
  if (segments[0] === "product" && segments[1]) {
    return { eventType: "product_view", path: clean, categorySlug: null, productSlug: segments[1] };
  }
  if (segments[0] === "find" && segments[1] && categoryIds.includes(segments[1])) {
    return { eventType: "category_view", path: clean, categorySlug: segments[1], productSlug: null };
  }
  if (segments.length === 1 && categoryIds.includes(segments[0])) {
    return { eventType: "category_view", path: clean, categorySlug: segments[0], productSlug: null };
  }
  return { eventType: "page_view", path: clean, categorySlug: null, productSlug: null };
}

/** Coarse screen-width class. This is not a device fingerprint and is not stored with any identifier. */
export function deviceClass(width: number): AnalyticsDevice {
  if (!Number.isFinite(width) || width <= 0) return "unknown";
  if (width < 640) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

/** Respect Global Privacy Control, Do Not Track and the visitor's own opt-out. */
export function trackingAllowed(win: Window): boolean {
  const nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl === true) return false;
  if (nav.doNotTrack === "1" || (win as Window & { doNotTrack?: string }).doNotTrack === "1") return false;
  try {
    if (win.localStorage.getItem(ANALYTICS_OPT_OUT_KEY) === "off") return false;
  } catch {
    // Storage blocked: analytics stays off to be safe.
    return false;
  }
  return true;
}

/** A random identifier for this browser tab. It lives in sessionStorage, so it ends when the tab closes. */
export function tabSessionId(win: Window): string {
  try {
    const existing = win.sessionStorage.getItem(SESSION_KEY);
    if (existing && /^[a-f0-9-]{36}$/.test(existing)) return existing;
    const created = randomUuid(win);
    win.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return randomUuid(win);
  }
}

/** A random identifier for this browser, kept in localStorage so returning visitors can be counted. */
export function persistentVisitorId(win: Window): string | null {
  try {
    const existing = win.localStorage.getItem(VISITOR_KEY);
    if (existing && /^[a-f0-9-]{36}$/.test(existing)) return existing;
    const created = randomUuid(win);
    win.localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return null;
  }
}

/** Removes the persistent identifier, so the browser is no longer linked to earlier activity. */
export function clearVisitorId(win: Window): void {
  try {
    win.localStorage.removeItem(VISITOR_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

export function deviceOf(win: Window): AnalyticsDevice {
  return deviceClass(win.innerWidth);
}

/**
 * Sends one event if tracking is allowed. Fire and forget: analytics never affects the page, and a
 * failed request is ignored.
 */
export function sendAnalyticsEvent(win: Window, payload: ClientEventPayload): void {
  if (!trackingAllowed(win)) return;
  const body = JSON.stringify({
    ...payload,
    path: payload.path ?? win.location.pathname,
    sessionId: tabSessionId(win),
    visitorId: persistentVisitorId(win),
    device: deviceOf(win),
  });
  win.fetch("/api/analytics", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => undefined);
}

function randomUuid(win: Window): string {
  const bytes = new Uint8Array(16);
  win.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
