import { describe, expect, it } from "vitest";
import { levenshtein, searchProducts, getSuggestions, tokenise } from "@/lib/search";

const top = (q: string) => searchProducts(q)[0]?.product.name ?? "";

describe("search", () => {
  it("tokenises and normalises", () => {
    expect(tokenise("  Sony  WH-1000XM5 ")).toEqual(["sony", "wh", "1000xm5"]);
  });

  it("finds products by brand and model", () => {
    expect(top("iPhone 16")).toMatch(/iPhone 16/);
    expect(top("Galaxy S25")).toMatch(/Galaxy S25/);
    expect(top("MacBook Air")).toMatch(/MacBook Air/);
    expect(top("HP Pavilion")).toMatch(/HP Pavilion/);
  });

  it("finds products by brand name", () => {
    const names = searchProducts("logitech").map((h) => h.product.brandId);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((b) => b === "logitech")).toBe(true);
  });

  it("tolerates a one-letter typo in longer words", () => {
    expect(searchProducts("macbok").length).toBeGreaterThan(0);
    expect(searchProducts("playstaton").length).toBeGreaterThan(0);
  });

  it("returns no results for unknown products", () => {
    expect(searchProducts("iPhone 17")).toEqual([]);
    expect(searchProducts("zzqqxx")).toEqual([]);
  });

  it("restricts results to a category when asked", () => {
    const hits = searchProducts("sony", "audio");
    expect(hits.every((h) => h.product.categoryId === "audio")).toBe(true);
  });

  it("levenshtein distance is correct", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("abc", "abc")).toBe(0);
  });

  it("suggestions need at least two characters and return products", () => {
    expect(getSuggestions("a")).toEqual([]);
    expect(getSuggestions("sony").some((s) => s.type === "product")).toBe(true);
  });
});
