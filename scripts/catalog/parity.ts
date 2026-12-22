/**
 * Parity between the JSON catalogue and the database read model.
 *
 * `diffProducts` compares the expected canonical products (built from the JSON) with the
 * products the database returns, field by field, in order. An empty result means parity.
 */
import type { Product } from "../../src/types";
import { publicProduct } from "../../src/lib/public-catalogue";
import type { SqlClient } from "./db";

/** Deterministic JSON: object keys sorted, undefined dropped, so equal data compares equal. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

export interface ParityDifference {
  productId: string;
  field: string;
  expected: unknown;
  actual: unknown;
}

/**
 * The public read model shows only what the public may see (see src/lib/public-catalogue.ts),
 * so parity compares the database with the public projection of the JSON. Unverified prices,
 * legacy images and retailer scores are absent from both sides.
 */
export function publicScope(products: Product[]): Product[] {
  return products.map(publicProduct);
}

/** Field-level comparison. Returns every difference found, or [] when they match. */
export function diffProducts(expected: Product[], actual: Product[]): ParityDifference[] {
  const differences: ParityDifference[] = [];
  if (expected.length !== actual.length) {
    differences.push({
      productId: "(catalogue)",
      field: "count",
      expected: expected.length,
      actual: actual.length,
    });
  }
  const byId = new Map(actual.map((p) => [p.id, p]));
  expected.forEach((exp, index) => {
    const act = byId.get(exp.id);
    if (!act) {
      differences.push({ productId: exp.id, field: "(missing)", expected: exp.id, actual: null });
      return;
    }
    if (actual[index]?.id !== exp.id) {
      differences.push({ productId: exp.id, field: "order", expected: index, actual: actual.findIndex((p) => p.id === exp.id) });
    }
    const keys = new Set([...Object.keys(exp), ...Object.keys(act)]);
    for (const key of [...keys].sort()) {
      const e = canonicalJson((exp as unknown as Record<string, unknown>)[key]);
      const a = canonicalJson((act as unknown as Record<string, unknown>)[key]);
      if (e !== a) {
        differences.push({
          productId: exp.id,
          field: key,
          expected: (exp as unknown as Record<string, unknown>)[key],
          actual: (act as unknown as Record<string, unknown>)[key],
        });
      }
    }
  });
  return differences;
}

/**
 * Reads the catalogue read model in its published order, as the website does. Images approved
 * through the review workflow are reviewed data managed outside the JSON, so they are left out of
 * the comparison. Everything else is compared as the public would see it.
 */
export async function readCatalogRead(db: SqlClient): Promise<Product[]> {
  const { rows } = await db.query<{ product: Product }>(
    "select product from public.catalog_products order by position"
  );
  return rows.map((r) => ({ ...r.product, images: r.product.images.filter((i) => i.reviewStatus !== "approved") }));
}
