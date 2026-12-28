import { setActiveCatalogue, type ActiveCatalogue } from "@/lib/catalogue-store";
import { getPublicCatalogue } from "./public-catalogue-cache";

/**
 * Loads the public catalogue (database, or the bundled fallback) and makes it the active one. For routes that run
 * outside the root layout, such as the sitemap.
 */
export async function loadActiveCatalogue(): Promise<ActiveCatalogue> {
  const { snapshot, source } = await getPublicCatalogue();
  const catalogue: ActiveCatalogue = {
    products: snapshot.products,
    categories: snapshot.categories,
    brands: snapshot.brands,
    retailers: snapshot.retailers,
    source,
  };
  setActiveCatalogue(catalogue);
  return catalogue;
}
