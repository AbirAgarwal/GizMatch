import { describe, expect, it } from "vitest";
import { BRANDS, CATEGORIES, LOCATIONS, PRODUCTS, RETAILERS, buildRetailerListings } from "@/lib/data";

describe("product dataset integrity", () => {
  it("has unique product ids and slugs", () => {
    const ids = PRODUCTS.map((p) => p.id);
    const slugs = PRODUCTS.map((p) => p.slug);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("references only known brands, categories and retailers", () => {
    const brandIds = new Set(BRANDS.map((b) => b.id));
    const categoryIds = new Set(CATEGORIES.map((c) => c.id));
    const retailerIds = new Set(RETAILERS.map((r) => r.id));
    for (const p of PRODUCTS) {
      expect(brandIds.has(p.brandId), `${p.id} brand`).toBe(true);
      expect(categoryIds.has(p.categoryId), `${p.id} category`).toBe(true);
      for (const r of p.retailerIds) expect(retailerIds.has(r), `${p.id} retailer ${r}`).toBe(true);
    }
  });

  it("covers every category with at least one product", () => {
    for (const c of CATEGORIES) {
      expect(PRODUCTS.some((p) => p.categoryId === c.id), c.id).toBe(true);
    }
  });

  it("has positive INR prices and a valid compile date", () => {
    for (const p of PRODUCTS) {
      // A price is either a positive number or explicitly absent. Never zero or negative.
      if (p.startingPriceINR !== null) expect(p.startingPriceINR).toBeGreaterThan(0);
      expect(p.startingPriceINR === null).toBe(p.priceStatus === "unavailable");
      expect(p.dataCompiledOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("never invents retailer prices or URLs", () => {
    for (const p of PRODUCTS) {
      for (const l of buildRetailerListings(p)) {
        expect(l.price).toBeNull();
        // Links are either absent or secure URLs to a retailer page or search. No fabricated product URLs.
        expect(l.url === null || l.url.startsWith("https://")).toBe(true);
        expect(l.availability).toBe("unknown");
      }
    }
  });

  it("has unverified ratings only (no fabricated rating)", () => {
    for (const p of PRODUCTS) expect(p.verifiedRating).toBeNull();
  });

  it("includes the required Indian city locations", () => {
    const names = LOCATIONS.map((l) => l.name);
    for (const city of ["Chennai", "Delhi NCR", "Mumbai", "Bengaluru", "Hyderabad", "Kolkata", "Pune", "Ahmedabad"]) {
      expect(names).toContain(city);
    }
  });
});
