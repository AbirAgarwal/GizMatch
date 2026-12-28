import type { Queryable } from "./db";
import type { Brand, Category, Product, Retailer } from "@/types";
import { assertSnapshot, type CatalogSnapshot } from "@/lib/catalog-snapshot";
import { publicProduct } from "@/lib/public-catalogue";

/**
 * Reads the public catalogue from the database, as the public reader role. The reader is given by the caller
 * (production: withReaderRole; tests: the in-memory database switched to the same role), so this module never
 * chooses its own privileges.
 *
 * Products come from the catalog_products view, which already applies the published, verified, approved and live
 * rules. The output passes the same validator as the build-time snapshot, so a broken catalogue is refused here too.
 */
export type PublicReader = <T>(fn: (q: Queryable) => Promise<T>) => Promise<T>;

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

function parseJsonValue<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}

export async function loadPublicCatalogue(read: PublicReader, supabaseUrl?: string): Promise<CatalogSnapshot> {
  const data = await read(async (q) => {
    const products = await q.query<{ product: unknown }>("select product from public.catalog_products order by position");
    const brands = await q.query<Brand>("select id, name, origin, website from public.brands order by position nulls last, id");
    const categories = await q.query<DbCategory>(
      "select id, name, short_name, path, description, icon, accent from public.categories order by sort_order nulls last, id"
    );
    const retailers = await q.query<Retailer>("select id, name, homepage from public.retailers order by position nulls last, id");
    return { products: products.rows, brands: brands.rows, categories: categories.rows, retailers: retailers.rows };
  });

  const mappedProducts = data.products.map((row) => {
    const p = parseJsonValue<Product>(row.product);
    return publicProduct({
      ...p,
      images: (p.images ?? []).map((image) => ({
        ...image,
        src:
          supabaseUrl && image.storageBucket && image.storagePath
            ? publicImageUrl(supabaseUrl, image.storageBucket, image.storagePath)
            : image.src,
      })),
    } as Product);
  });

  const snapshot: CatalogSnapshot = {
    source: "database",
    generatedAt: new Date().toISOString(),
    brands: data.brands,
    categories: data.categories.map((c) => ({
      id: c.id,
      name: c.name,
      shortName: c.short_name,
      path: c.path,
      description: c.description,
      icon: c.icon,
      accent: c.accent,
    })) as Category[],
    retailers: data.retailers,
    products: mappedProducts,
  };
  assertSnapshot(snapshot);
  return snapshot;
}
