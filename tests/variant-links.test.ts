import { describe, expect, it } from "vitest";
import { buildRetailerListings, getProducts, searchQuery } from "../src/lib/data";

describe("retailer links for an exact variant", () => {
  const product = getProducts().find((p) => p.variants.length > 0)!;
  const label = product.variants[0].label;

  it("searches for the chosen variant, not only the model", () => {
    const links = buildRetailerListings(product, label);
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) {
      expect(decodeURIComponent(l.url ?? "")).toContain(label);
    }
  });

  it("does not use a stored product page for a chosen variant", () => {
    const withPage = { ...product, retailerRatings: [{ retailerId: product.retailerIds[0], score: null, reviewCount: null, productUrl: "https://example.test/item", lastVerified: "2026-12-28" }] };
    const links = buildRetailerListings(withPage, label);
    expect(links.some((l) => l.url === "https://example.test/item")).toBe(false);
  });

  it("keeps the product-level link when no variant is chosen", () => {
    const withPage = { ...product, retailerRatings: [{ retailerId: product.retailerIds[0], score: null, reviewCount: null, productUrl: "https://example.test/item", lastVerified: "2026-12-28" }] };
    const links = buildRetailerListings(withPage);
    expect(links.some((l) => l.url === "https://example.test/item")).toBe(true);
  });

  it("encodes the variant label in the query", () => {
    const links = buildRetailerListings(product, "12 GB / 128 GB");
    for (const l of links) expect(l.url).not.toMatch(/ \//);
  });
});

describe("search text", () => {
  it("does not repeat the model when the name already contains it", () => {
    expect(searchQuery({ name: "Google Pixel 9", model: "Pixel 9" }, "12 GB / 128 GB")).toBe("Google Pixel 9 12 GB 128 GB");
  });
  it("adds the model when the name does not contain it", () => {
    expect(searchQuery({ name: "Sony Headphones", model: "WH-1000XM5" })).toBe("Sony Headphones WH-1000XM5");
  });
});
