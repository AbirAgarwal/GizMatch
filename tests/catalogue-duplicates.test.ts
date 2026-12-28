import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "src", "data");

function loadAllProducts(): { id: string; brandId: string; model: string; name: string; categoryId: string }[] {
  const files = [
    ...readdirSync(join(ROOT, "products")).map((f) => join(ROOT, "products", f)),
    ...readdirSync(join(ROOT, "phones")).filter((f) => f.endsWith(".json")).map((f) => join(ROOT, "phones", f)),
  ];
  const all: { id: string; brandId: string; model: string; name: string; categoryId: string }[] = [];
  for (const file of files) {
    const parsed = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const list = Array.isArray(parsed) ? parsed : parsed.products ?? [];
    all.push(...list);
  }
  return all;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

describe("catalogue duplicate detection", () => {
  const products = loadAllProducts();

  it("has no two products with the same id", () => {
    const ids = products.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has no two products with the same brand and model", () => {
    const keys = products.map((p) => `${p.brandId}|${norm(p.model)}`);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    expect(dupes).toEqual([]);
  });

  it("has no two smartphones with the same display name", () => {
    const names = products.filter((p) => p.categoryId === "smartphones").map((p) => norm(p.name));
    const dupes = names.filter((n, i) => names.indexOf(n) !== i);
    expect(dupes).toEqual([]);
  });
});
