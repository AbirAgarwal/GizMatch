import { describe, expect, it } from "vitest";
import { getProducts } from "@/lib/data";
import { recommend } from "@/lib/recommend";
import type { Product } from "@/types";

/**
 * The verified-price budget branch of the recommendation engine. A budget is matched only against
 * verified prices: an unpriced product is never recommended under a budget, and no price is invented.
 */

const phones = getProducts().filter((p) => p.categoryId === "smartphones");

/** The first `prices.length` phones get that verified price; the rest have none. */
function withVerifiedPrices(list: Product[], prices: number[]): Product[] {
  return list.map((p, i) =>
    i < prices.length
      ? { ...p, startingPriceINR: prices[i], priceStatus: "verified" as const }
      : { ...p, startingPriceINR: null, priceStatus: "unavailable" as const }
  );
}

function priceOf(products: Product[], id: string): number | null {
  return products.find((p) => p.id === id)?.startingPriceINR ?? null;
}

describe("budget matching uses verified prices only", () => {
  it("recommends only products whose verified price is within the budget", () => {
    const priced = withVerifiedPrices(phones, [40000, 90000, 150000]);
    const r = recommend("smartphones", { budget: "100000" }, priced);
    expect(r.ok).toBe(true);
    expect(r.results.length).toBeGreaterThan(0);
    for (const result of r.results) {
      const price = priceOf(priced, result.productId);
      expect(price, result.productId).not.toBeNull();
      expect(price!).toBeLessThanOrEqual(100000);
      expect(result.withinBudget).toBe(true);
    }
  });

  it("never recommends a product with no verified price under a budget", () => {
    const priced = withVerifiedPrices(phones, [40000, 60000]);
    const unpricedIds = new Set(priced.filter((p) => p.startingPriceINR === null).map((p) => p.id));
    const r = recommend("smartphones", { budget: "100000" }, priced);
    for (const result of r.results) expect(unpricedIds.has(result.productId), result.productId).toBe(false);
  });

  it("never recommends a product whose verified price is above the budget", () => {
    const priced = withVerifiedPrices(phones, [150000, 160000, 170000]);
    const r = recommend("smartphones", { budget: "100000" }, priced);
    expect(r.ok).toBe(false);
    expect(r.results).toEqual([]);
    expect(r.message).toMatch(/No smartphones in our catalogue start at or below your budget/);
  });

  it("when no product in the category has a verified price, the budget is not applied and the result says so", () => {
    const unpriced = withVerifiedPrices(phones, []);
    const r = recommend("smartphones", { budget: "100000" }, unpriced);
    expect(r.ok).toBe(true);
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.message).toMatch(/Your budget was not applied: verified prices are not published for smartphones yet/);
    for (const res of r.results) expect(res.matchPercent).toBeGreaterThanOrEqual(0);
  });
});

describe("value within the budget raises the score of a cheaper product", () => {
  it("of two otherwise identical phones, the one with more headroom under the budget scores higher", () => {
    const base = phones[0];
    const cheaper = { ...base, id: "budget-test-cheaper", slug: "budget-test-cheaper", startingPriceINR: 30000, priceStatus: "verified" as const };
    const dearer = { ...base, id: "budget-test-dearer", slug: "budget-test-dearer", startingPriceINR: 90000, priceStatus: "verified" as const };
    const r = recommend("smartphones", { budget: "100000" }, [cheaper, dearer]);
    expect(r.ok).toBe(true);
    const score = (id: string) => r.results.find((x) => x.productId === id)?.matchPercent;
    const cheaperScore = score("budget-test-cheaper");
    const dearerScore = score("budget-test-dearer");
    expect(cheaperScore, "cheaper product is scored").toBeTypeOf("number");
    expect(dearerScore, "dearer product is scored").toBeTypeOf("number");
    expect(cheaperScore!).toBeGreaterThan(dearerScore!);
  });

  it("without a budget, the budget criterion does not apply, so unpriced products are still ranked", () => {
    const unpriced = withVerifiedPrices(phones, []);
    const r = recommend("smartphones", {}, unpriced);
    expect(r.ok).toBe(true);
    expect(r.results.length).toBeGreaterThan(0);
  });
});
