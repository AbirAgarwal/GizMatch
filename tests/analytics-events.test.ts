import { describe, expect, it } from "vitest";
import { normaliseSearchQuery, validateAnalyticsEvent } from "@/lib/analytics";
import { deviceClass, eventForPath } from "@/lib/analytics-client";
import { istDateString, resolveRange } from "@/lib/date-range";

const SESSION = "11111111-2222-4333-8444-555555555555";
const VISITOR = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const base = { sessionId: SESSION, visitorId: VISITOR, path: "/x" };

describe("analytics event validation", () => {
  it("accepts each supported event type with the slug it needs", () => {
    expect(validateAnalyticsEvent({ ...base, eventType: "product_view", productSlug: "apple-iphone-16" })).not.toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "category_view", path: "/laptops", categorySlug: "laptops" })).not.toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "compare_add", path: "/compare", productSlug: "apple-iphone-16" })).not.toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "wishlist_add", productSlug: "apple-iphone-16" })).not.toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "recommendation_completed", path: "/find/laptops", categorySlug: "laptops" })).not.toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "retailer_click", productSlug: "apple-iphone-16", retailerSlug: "flipkart" })).not.toBeNull();
  });

  it("requires the slug each event type needs", () => {
    expect(validateAnalyticsEvent({ ...base, eventType: "product_view" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "category_view" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "retailer_click", productSlug: "x" })).toBeNull();
  });

  it("refuses unknown event types and malformed identifiers", () => {
    expect(validateAnalyticsEvent({ ...base, eventType: "purchase" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "page_view", sessionId: "not-a-uuid" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "page_view", visitorId: "bad" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "page_view", productSlug: "Has Spaces" })).toBeNull();
  });

  it("never accepts a query string or fragment in the path", () => {
    expect(validateAnalyticsEvent({ ...base, eventType: "page_view", path: "/search?q=secret" })).toBeNull();
    expect(validateAnalyticsEvent({ ...base, eventType: "page_view", path: "/x#token" })).toBeNull();
  });

  it("accepts an event with no persistent visitor identifier", () => {
    const event = validateAnalyticsEvent({ sessionId: SESSION, eventType: "page_view", path: "/" });
    expect(event?.visitorId).toBeNull();
  });

  it("keeps a search term only when the search returned results", () => {
    const found = validateAnalyticsEvent({ ...base, eventType: "search", path: "/search", searchQuery: "  iPhone  16 ", resultCount: 3 });
    expect(found?.searchQuery).toBe("iphone 16");
    const none = validateAnalyticsEvent({ ...base, eventType: "search", path: "/search", searchQuery: "private thing", resultCount: 0 });
    expect(none?.searchQuery).toBeNull();
    expect(none?.resultCount).toBe(0);
  });

  it("rejects search terms outside a product-name alphabet", () => {
    expect(normaliseSearchQuery("a@b.com")).toBeNull();
    expect(normaliseSearchQuery("   ")).toBeNull();
    expect(normaliseSearchQuery("x".repeat(61))).toBeNull();
    expect(normaliseSearchQuery("Galaxy S25+")).toBe("galaxy s25+");
  });

  it("does not keep a search term that looks like a phone number", () => {
    expect(normaliseSearchQuery("9876543210")).toBeNull();
    expect(normaliseSearchQuery("call 98765 43210")).toBeNull();
    expect(normaliseSearchQuery("iphone 16 128")).toBe("iphone 16 128");
  });
});

describe("client event mapping", () => {
  const categories = ["laptops", "phones"];

  it("maps product, category and other pages", () => {
    expect(eventForPath("/product/apple-iphone-16", categories)).toMatchObject({ eventType: "product_view", productSlug: "apple-iphone-16" });
    expect(eventForPath("/find/laptops", categories)).toMatchObject({ eventType: "category_view", categorySlug: "laptops" });
    expect(eventForPath("/laptops", categories)).toMatchObject({ eventType: "category_view", categorySlug: "laptops" });
    expect(eventForPath("/compare?ids=a,b", categories)).toMatchObject({ eventType: "page_view", path: "/compare" });
  });

  it("never records a query string as part of the path", () => {
    expect(eventForPath("/search?q=secret", categories).path).toBe("/search");
  });

  it("classifies screen width into coarse groups", () => {
    expect(deviceClass(375)).toBe("mobile");
    expect(deviceClass(800)).toBe("tablet");
    expect(deviceClass(1440)).toBe("desktop");
    expect(deviceClass(0)).toBe("unknown");
  });
});

describe("date ranges", () => {
  const now = Date.UTC(2026, 11, 26, 12, 0, 0);
  const DAY = 24 * 60 * 60 * 1000;

  it("returns rolling windows for day, week and month", () => {
    const week = resolveRange({ range: "week" }, now);
    expect("error" in week).toBe(false);
    if (!("error" in week)) expect(now - week.start.getTime()).toBe(7 * DAY);
    const month = resolveRange({ range: "month" }, now);
    if (!("error" in month)) expect(now - month.start.getTime()).toBe(30 * DAY);
    const day = resolveRange({ range: "day" }, now);
    if (!("error" in day)) expect(now - day.start.getTime()).toBe(DAY);
    if (!("error" in day)) expect(day.end.getTime()).toBeGreaterThan(now);
  });

  it("uses a week when the preset is unknown", () => {
    const r = resolveRange({ range: "decade" }, now);
    if (!("error" in r)) expect(r.preset).toBe("week");
  });

  it("reads custom dates as whole days in India Standard Time", () => {
    const r = resolveRange({ range: "custom", from: "2026-12-01", to: "2026-12-03" }, now);
    if ("error" in r) throw new Error(r.error);
    expect(r.start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-03T18:30:00.000Z");
    expect(r.from).toBe("2026-12-01");
    expect(r.to).toBe("2026-12-03");
  });

  it("refuses invalid, reversed, future and overlong custom ranges", () => {
    expect("error" in resolveRange({ range: "custom", from: "2026-02-30", to: "2026-03-01" }, now)).toBe(true);
    expect("error" in resolveRange({ range: "custom", from: "2026-12-05", to: "2026-12-01" }, now)).toBe(true);
    expect("error" in resolveRange({ range: "custom", from: "2026-12-01", to: "2027-12-30" }, now)).toBe(true);
    expect("error" in resolveRange({ range: "custom", from: "2027-01-01", to: "2027-01-02" }, now)).toBe(true);
    expect("error" in resolveRange({ range: "custom", from: "2025-01-01", to: "2026-12-31" }, now)).toBe(true);
  });

  it("formats instants as India calendar dates", () => {
    expect(istDateString(new Date("2026-12-26T19:00:00Z"))).toBe("2026-12-27");
  });
});
