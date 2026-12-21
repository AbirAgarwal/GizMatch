import { describe, expect, it } from "vitest";
import { BRANDS, PRODUCTS } from "@/lib/data";
import { PHONE_PRODUCTS } from "@/data/phones";

describe("catalogue integrity", () => {
  it("product IDs and slugs are unique across the whole catalogue", () => {
    const ids = PRODUCTS.map((p) => p.id);
    const slugs = PRODUCTS.map((p) => p.slug);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("every product references a known brand", () => {
    const brandIds = new Set(BRANDS.map((b) => b.id));
    for (const p of PRODUCTS) expect(brandIds.has(p.brandId), p.id).toBe(true);
  });

  it("dates are valid YYYY-MM-DD and announced dates precede release dates", () => {
    for (const p of PRODUCTS) {
      expect(p.launchedOn, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (p.announcedOn) {
        expect(p.announcedOn, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(p.announcedOn <= p.launchedOn, p.id).toBe(true);
      }
    }
  });

  it("every phone record cites at least one https source", () => {
    expect(PHONE_PRODUCTS.length).toBeGreaterThan(0);
    for (const p of PHONE_PRODUCTS) {
      expect(p.sources?.length ?? 0, p.id).toBeGreaterThan(0);
      for (const s of p.sources ?? []) {
        expect(s.url.startsWith("https://"), p.id).toBe(true);
        expect(s.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });

  it("approved images carry source and licence details", () => {
    for (const p of PRODUCTS) {
      for (const img of p.images) {
        if (img.reviewStatus !== "approved") continue;
        expect(img.src?.startsWith("https://") || img.storageBucket !== null, p.id).toBe(true);
        expect(img.sourceUrl?.startsWith("https://"), p.id).toBe(true);
        expect(img.license?.length ?? 0, p.id).toBeGreaterThan(0);
        expect(img.credit?.length ?? 0, p.id).toBeGreaterThan(0);
      }
    }
  });

  it("images that are not approved are labelled, never presented as licensed", () => {
    for (const p of PRODUCTS) {
      for (const img of p.images) {
        if (img.reviewStatus === "approved") continue;
        expect(img.reviewStatus, p.id).toBe("legacy_unverified");
        expect(img.license, p.id).toBeNull();
        expect(img.src?.startsWith("/products/"), p.id).toBe(true);
      }
    }
  });
});
