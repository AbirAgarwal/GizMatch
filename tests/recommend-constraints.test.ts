import { describe, expect, it } from "vitest";
import { getProducts } from "../src/lib/data";
import { recommend, screenMatches } from "../src/lib/recommend";
import type { Product } from "../src/types";

const phones = getProducts().filter((p) => p.categoryId === "smartphones");
const sizeOf = (id: string) => {
  const v = getProducts().find((p) => p.id === id)!.specs.display_in;
  return typeof v === "number" ? v : undefined;
};

describe("explicit screen-size preference is an eligibility rule", () => {
  it("compact: never returns a phone of 6.2 inches or larger", () => {
    const r = recommend("smartphones", { screen: "compact" }, phones);
    for (const res of r.results) {
      const size = sizeOf(res.productId);
      expect(size, res.productId).toBeDefined();
      expect(size!).toBeLessThan(6.2);
    }
  });

  it("medium: every result is in the 6.2 to 6.5 inch range", () => {
    const r = recommend("smartphones", { screen: "medium" }, phones);
    for (const res of r.results) {
      const size = sizeOf(res.productId)!;
      expect(size).toBeGreaterThanOrEqual(6.2);
      expect(size).toBeLessThanOrEqual(6.5);
    }
  });

  it("does not give an incompatible product a high score by ranking it above others", () => {
    const r = recommend("smartphones", { screen: "compact" }, phones);
    for (const res of r.results) expect(res.weaknesses.some((w) => /outside your preferred size/.test(w))).toBe(false);
  });

  it("says how many products were left out", () => {
    const r = recommend("smartphones", { screen: "compact" }, phones);
    expect(r.message ?? "").toMatch(/left out because/);
  });

  it("excludes a phone whose screen size is not in the data", () => {
    const base = phones[0];
    const unknown: Product = { ...base, id: "unknown-size", specs: { ...base.specs, display_in: undefined as never } };
    const r = recommend("smartphones", { screen: "large" }, [unknown]);
    expect(r.ok).toBe(false);
    expect(r.results).toEqual([]);
  });

  it("refuses clearly when no product matches the size preference", () => {
    const big = phones.find((p) => (sizeOf(p.id) ?? 0) > 6.5)!;
    const r = recommend("smartphones", { screen: "compact" }, [big]);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/match your screen size preference/);
  });

  it("the size rule itself", () => {
    expect(screenMatches("compact", 6.1)).toBe(true);
    expect(screenMatches("compact", 6.2)).toBe(false);
    expect(screenMatches("medium", 6.2)).toBe(true);
    expect(screenMatches("medium", 6.6)).toBe(false);
    expect(screenMatches("large", 6.7)).toBe(true);
  });
});
