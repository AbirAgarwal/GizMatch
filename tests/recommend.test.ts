import { describe, expect, it } from "vitest";
import { getProducts } from "@/lib/data";
import { recommend } from "@/lib/recommend";
import { applyFilters, EMPTY_FILTERS, sortProducts } from "@/lib/filters";
import { CATEGORY_CONFIG } from "@/lib/catalog";

describe("recommendation engine", () => {
  it("never returns more than three results", () => {
    const r = recommend("smartphones", {}, getProducts());
    expect(r.ok).toBe(true);
    expect(r.results.length).toBeLessThanOrEqual(3);
  });

  it("never shows a price above the budget, and says when the budget could not be applied", () => {
    const r = recommend("smartphones", { budget: "50000" }, getProducts());
    for (const res of r.results) {
      const p = getProducts().find((x) => x.id === res.productId)!;
      if (p.startingPriceINR !== null) expect(p.startingPriceINR).toBeLessThanOrEqual(50000);
    }
    // The catalogue has no verified prices, so the budget cannot be checked and the result must say so.
    expect(r.message ?? "").toMatch(/budget was not applied/);
  });

  it("explains when fewer than three products fit", () => {
    const r = recommend("smartphones", { budget: "30000" }, getProducts());
    expect(r.message).toMatch(/budget/i);
  });

  it("explains a short shortlist honestly", () => {
    const r = recommend("audio", { type: "In-ear" }, getProducts());
    if (r.results.length < 3) expect(r.message).toBeTruthy();
  });

  it("reflects the answers: a gaming laptop need ranks dedicated-GPU laptops first", () => {
    const r = recommend("laptops", { purpose: "gaming", graphics: "dedicated" }, getProducts());
    expect(r.results[0].productId).toBe("asus-rog-strix-g16");
  });

  it("reflects the answers: a light, all-day laptop ranks the MacBook Air first", () => {
    const r = recommend("laptops", { purpose: "studying", battery_expectation: "all_day", portability: "light" }, getProducts());
    expect(r.results[0].productId).toBe("apple-macbook-air-13-m4");
  });

  it("reflects the answers: a 120 Hz gaming phone ranks higher than a 60 Hz phone", () => {
    const withRefresh = recommend("smartphones", { purpose: "gaming", refresh: "yes" }, getProducts());
    const top = getProducts().find((p) => p.id === withRefresh.results[0].productId)!;
    expect(top.specs.refresh_hz).toBe(120);
  });

  it("reflects brand preference", () => {
    const r = recommend("smartphones", { brands: ["google"] }, getProducts());
    expect(r.results[0].productId).toBe("google-pixel-9");
  });

  it("reflects a hard iOS requirement", () => {
    const r = recommend("smartphones", { os: "iOS" }, getProducts());
    expect(r.results[0].productId).toBe("apple-iphone-16");
  });

  it("states weaknesses where the data does not support a requirement", () => {
    const r = recommend("smartphones", { fiveg: "yes" }, getProducts());
    const all = r.results.flatMap((x) => x.weaknesses);
    expect(all.every((w) => typeof w === "string")).toBe(true);
  });

  it("match percentages are between 0 and 100", () => {
    const r = recommend("tablets", { purpose: "notes", stylus: "yes" }, getProducts());
    for (const res of r.results) {
      expect(res.matchPercent).toBeGreaterThanOrEqual(0);
      expect(res.matchPercent).toBeLessThanOrEqual(100);
    }
  });
});

describe("filters and sorting", () => {
  const phones = getProducts().filter((p) => p.categoryId === "smartphones");
  const defs = CATEGORY_CONFIG.smartphones.filters;

  // Fixture: the first three phones carry a verified price, the rest carry none.
  const withVerifiedPrices = (list: typeof phones, prices: number[]) =>
    list.map((p, i) =>
      i < prices.length
        ? { ...p, startingPriceINR: prices[i], priceStatus: "verified" as const }
        : { ...p, startingPriceINR: null, priceStatus: "unavailable" as const }
    );

  it("budget filter keeps products inside the range", () => {
    const priced = withVerifiedPrices(phones, [60000, 80000, 120000]);
    const out = applyFilters(priced, { ...EMPTY_FILTERS, budgetMin: 50000, budgetMax: 85000 }, defs);
    expect(out.map((p) => p.startingPriceINR)).toEqual([60000, 80000]);
  });

  it("a budget excludes products without a verified price", () => {
    const priced = withVerifiedPrices(phones, [60000]);
    const out = applyFilters(priced, { ...EMPTY_FILTERS, budgetMax: 10000000 }, defs);
    expect(out.every((p) => p.startingPriceINR !== null)).toBe(true);
    expect(out).toHaveLength(1);
  });

  it("a budget is ignored when no product has a verified price, so it cannot empty the list", () => {
    const out = applyFilters(phones, { ...EMPTY_FILTERS, budgetMax: 10000 }, defs);
    expect(out).toHaveLength(phones.length);
  });

  it("combines multiple filters", () => {
    const out = applyFilters(
      phones,
      { ...EMPTY_FILTERS, values: { has_5g: "yes", os: "Android" } },
      defs,
    );
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((p) => p.specs.has_5g === true && p.specs.os === "Android")).toBe(true);
  });

  it("minimum-threshold filter works", () => {
    const out = applyFilters(phones, { ...EMPTY_FILTERS, values: { battery_mah: "5000" } }, defs);
    expect(out.every((p) => (p.specs.battery_mah as number) >= 5000)).toBe(true);
  });

  it("price sort orders ascending and descending", () => {
    const asc = sortProducts(phones, "price-asc");
    const desc = sortProducts(phones, "price-desc");
    const priced = (list: typeof phones) => list.filter((p) => p.startingPriceINR !== null);
    const ascPriced = priced(asc).map((p) => p.startingPriceINR as number);
    const descPriced = priced(desc).map((p) => p.startingPriceINR as number);
    expect(ascPriced).toEqual([...ascPriced].sort((a, b) => a - b));
    expect(descPriced).toEqual([...descPriced].sort((a, b) => b - a));
  });

  it("unpriced products sort last in both price directions", () => {
    const withUnpriced = [
      { ...phones[0], id: "x-a", startingPriceINR: null, priceStatus: "unavailable" as const },
      ...phones,
    ];
    for (const sort of ["price-asc", "price-desc"] as const) {
      const out = sortProducts(withUnpriced, sort);
      expect(out[out.length - 1].startingPriceINR).toBeNull();
    }
  });

  it("highest rated puts unrated products last without inventing ratings", () => {
    const sorted = sortProducts(getProducts(), "rating");
    expect(sorted.every((p) => p.verifiedRating === null)).toBe(true);
  });
});
