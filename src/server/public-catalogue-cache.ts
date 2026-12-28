import { unstable_cache } from "next/cache";
import bundled from "@/generated/catalog.snapshot.json";
import type { CatalogSnapshot } from "@/lib/catalog-snapshot";
import { withReaderRole } from "./db";
import { loadPublicCatalogue } from "./public-catalogue";
import { withRepositoryImages } from "@/lib/repo-images";

/**
 * The public catalogue, read from the database on the server and cached in Next's data cache.
 *
 * - Reads run as the public reader role (gizmatch_reader), never as an administrator.
 * - A successful read is cached for five minutes and under the tag "catalogue", so an administrator's publication
 *   clears it immediately (see catalogue-revalidate.ts). Failed reads are not cached.
 * - If the database is unavailable or the catalogue fails its safety checks, the site falls back to the snapshot
 *   bundled at build time. That snapshot was produced by the same export rules, so it is public-safe too.
 */
export const CATALOGUE_TAG = "catalogue";

const readFromDatabase = unstable_cache(
  async () => loadPublicCatalogue((fn) => withReaderRole(fn), process.env.NEXT_PUBLIC_SUPABASE_URL),
  ["public-catalogue-v1"],
  { revalidate: 300, tags: [CATALOGUE_TAG] }
);

export interface PublicCatalogueResult {
  snapshot: CatalogSnapshot;
  source: "database" | "bundled";
}

/**
 * Applies the image precedence rule to whichever catalogue was loaded: approved database images first,
 * repository images for products that have none.
 */
function withImages(snapshot: CatalogSnapshot): CatalogSnapshot {
  return { ...snapshot, products: withRepositoryImages(snapshot.products) };
}

export async function getPublicCatalogue(): Promise<PublicCatalogueResult> {
  try {
    return { snapshot: withImages(await readFromDatabase()), source: "database" };
  } catch (error) {
    // Report the reason without the connection string or any row data.
    console.error("Public catalogue read failed; using the bundled snapshot.", error instanceof Error ? error.name : "unknown");
    return { snapshot: withImages(bundled as unknown as CatalogSnapshot), source: "bundled" };
  }
}
