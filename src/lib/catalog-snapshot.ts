/**
 * The catalogue snapshot shape and its safety checks. Shared by the build-time export and the
 * runtime database reader, so both enforce the same rules. Pure: no database or network code.
 */
import type { Brand, Category, Product, Retailer } from "@/types";
import { publicLeaks } from "@/lib/public-catalogue";

export interface CatalogSnapshot {
  source: "supabase" | "json" | "database";
  generatedAt: string;
  brands: Brand[];
  categories: Category[];
  retailers: Retailer[];
  products: Product[];
}

export function assertSnapshot(snapshot: CatalogSnapshot): void {
  if (snapshot.products.length === 0) throw new Error("Catalogue snapshot has no products");
  if (snapshot.brands.length === 0 || snapshot.categories.length === 0 || snapshot.retailers.length === 0) {
    throw new Error("Catalogue snapshot is missing brands, categories or retailers");
  }
  const brands = new Set(snapshot.brands.map((b) => b.id));
  const categories = new Set(snapshot.categories.map((c) => c.id));
  const retailers = new Set(snapshot.retailers.map((r) => r.id));
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const p of snapshot.products) {
    const leaks = publicLeaks(p);
    if (leaks.length) throw new Error(`Snapshot is not public-safe: ${leaks.join("; ")}`);
    if (ids.has(p.id) || slugs.has(p.slug)) throw new Error(`Duplicate product in snapshot: ${p.id}`);
    ids.add(p.id);
    slugs.add(p.slug);
    if (!brands.has(p.brandId)) throw new Error(`Product ${p.id} references unknown brand ${p.brandId}`);
    if (!categories.has(p.categoryId)) throw new Error(`Product ${p.id} references unknown category ${p.categoryId}`);
    for (const r of p.retailerIds) {
      if (!retailers.has(r)) throw new Error(`Product ${p.id} references unknown retailer ${r}`);
    }
    for (const image of p.images) {
      if (image.reviewStatus === "approved" && !image.src) {
        throw new Error(`Approved image for ${p.id} has no address`);
      }
    }
  }
}
