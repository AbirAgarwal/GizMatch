/**
 * Writes src/generated/catalog.snapshot.json, the catalogue the website builds from.
 *
 * Source selection
 *   CATALOG_SOURCE=supabase  Read the published catalogue from the Supabase project with the
 *                            publishable key (row-level security applies). Default when the
 *                            Supabase URL and publishable key are set.
 *   CATALOG_SOURCE=json      Use the repository JSON files. Local development only.
 *
 * On Vercel the source must be supabase. A build that cannot reach the database fails
 * instead of quietly publishing older data.
 *
 * Nothing secret is written to the snapshot. Only public catalogue data is stored in it.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Brand, Category, Product, Retailer } from "../../src/types";
import { publicLeaks, publicProduct } from "../../src/lib/public-catalogue";
import { loadLocalEnv, supabaseOrigin } from "./db";
import { loadValidatedCatalog } from "./model";

export const SNAPSHOT_PATH = path.join(process.cwd(), "src", "generated", "catalog.snapshot.json");

export interface CatalogSnapshot {
  source: "supabase" | "json";
  generatedAt: string;
  brands: Brand[];
  categories: Category[];
  retailers: Retailer[];
  products: Product[];
}

interface DbCategory {
  id: string;
  name: string;
  short_name: string;
  path: string;
  description: string;
  icon: string;
  accent: string;
}

function publicImageUrl(supabaseUrl: string, bucket: string, storagePath: string): string {
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${storagePath}`;
}

export async function snapshotFromSupabase(url: string, key: string): Promise<CatalogSnapshot> {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const [products, brands, categories, retailers] = await Promise.all([
    client.from("catalog_products").select("product, position").order("position").range(0, 9999),
    client.from("brands").select("id, name, origin, website").order("position"),
    client.from("categories").select("id, name, short_name, path, description, icon, accent").order("sort_order"),
    client.from("retailers").select("id, name, homepage").order("position"),
  ]);
  for (const result of [products, brands, categories, retailers]) {
    if (result.error) throw new Error(`Supabase read failed: ${result.error.message}`);
  }

  const mappedProducts = (products.data ?? []).map((row) => {
    const p = row.product as Product;
    return {
      ...p,
      images: (p.images ?? []).map((image) => ({
        ...image,
        src:
          image.storageBucket && image.storagePath
            ? publicImageUrl(url, image.storageBucket, image.storagePath)
            : image.src,
      })),
    } as Product;
  });

  return {
    source: "supabase",
    generatedAt: new Date().toISOString(),
    brands: (brands.data ?? []) as Brand[],
    categories: ((categories.data ?? []) as unknown as DbCategory[]).map((c) => ({
      id: c.id,
      name: c.name,
      shortName: c.short_name,
      path: c.path,
      description: c.description,
      icon: c.icon,
      accent: c.accent,
    })) as Category[],
    retailers: (retailers.data ?? []) as Retailer[],
    products: mappedProducts.map(publicProduct),
  };
}

export function snapshotFromJson(): CatalogSnapshot {
  const catalog = loadValidatedCatalog();
  return {
    source: "json",
    generatedAt: new Date().toISOString(),
    brands: catalog.source.brands,
    categories: catalog.source.categories,
    retailers: catalog.source.retailers,
    products: catalog.canonical.map(publicProduct),
  };
}

/** Structural checks on the snapshot. A failure stops the build. */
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

async function main() {
  loadLocalEnv(".env.supabase.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ? supabaseOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL) : undefined;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const configured = Boolean(url && key);
  const mode = process.env.CATALOG_SOURCE ?? (configured ? "supabase" : "json");

  if (process.env.VERCEL && mode !== "supabase") {
    throw new Error("On Vercel, CATALOG_SOURCE must be 'supabase'. The build refuses to publish JSON data.");
  }

  let snapshot: CatalogSnapshot;
  if (mode === "supabase") {
    if (!configured) {
      throw new Error("CATALOG_SOURCE=supabase needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    }
    snapshot = await snapshotFromSupabase(url!, key!);
  } else if (mode === "json") {
    console.warn("Using the repository JSON catalogue (local fallback).");
    snapshot = snapshotFromJson();
  } else {
    throw new Error(`Unknown CATALOG_SOURCE "${mode}". Use "supabase" or "json".`);
  }

  assertSnapshot(snapshot);
  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot));
  console.log(`Catalogue snapshot: ${snapshot.products.length} products from ${snapshot.source}.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
