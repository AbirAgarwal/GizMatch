/**
 * Catalogue accessors for pages, components and helpers. The data comes from the active catalogue store
 * (src/lib/catalogue-store.ts), which the root layout fills from the database, with the bundled snapshot as fallback.
 */
import locationsJson from "@/data/locations.json";
import type { Brand, Category, CategoryId, Location, Product, Retailer, RetailerListing } from "@/types";
import { activeCatalogue, catalogueIndex } from "./catalogue-store";

export const LOCATIONS = locationsJson as Location[];

export function getProducts(): Product[] {
  return activeCatalogue().products;
}
export function getCategories(): Category[] {
  return activeCatalogue().categories;
}
export function getBrands(): Brand[] {
  return activeCatalogue().brands;
}
export function getRetailers(): Retailer[] {
  return activeCatalogue().retailers;
}

/** Retailer links for a product: the verified listing URL where one exists, otherwise a search for the model. Prices are never invented. */
/** Search text for a product, without repeating the model when the name already contains it. */
export function searchQuery(product: Pick<Product, "name" | "model">, variantLabel?: string): string {
  const model = product.name.toLowerCase().includes(product.model.toLowerCase()) ? "" : product.model;
  const variant = variantLabel ? variantLabel.replace(/\s*\/\s*/g, " ") : "";
  return [product.name, model, variant].filter(Boolean).join(" ");
}

/**
 * Retailer links for a product. With a variant label, each link is a search for that exact variant, and no
 * product-page URL is used, because a stored product page is not tied to a variant.
 */
export function buildRetailerListings(product: Product, variantLabel?: string): RetailerListing[] {
  return product.retailerIds
    .map((id) => catalogueIndex().retailerById.get(id))
    .filter((r): r is Retailer => Boolean(r))
    .map((r) => {
      const query = encodeURIComponent(searchQuery(product, variantLabel));
      const searchUrls: Record<string, string> = {
        "amazon-in": `https://www.amazon.in/s?k=${query}`,
        flipkart: `https://www.flipkart.com/search?q=${query}`,
        croma: `https://www.croma.com/searchB?q=${query}`,
        "reliance-digital": `https://www.reliancedigital.in/search?q=${query}`,
      };
      const verifiedUrl = variantLabel ? undefined : product.retailerRatings?.find((rating) => rating.retailerId === r.id)?.productUrl;
      return {
        retailerId: r.id,
        price: null,
        offer: null,
        availability: "unknown" as const,
        delivery: null,
        lastUpdated: product.dataCompiledOn,
        url: verifiedUrl ?? searchUrls[r.id] ?? r.homepage,
      };
    });
}

export function getProductBySlug(slug: string): Product | undefined {
  return catalogueIndex().bySlug.get(slug);
}

export function getProductById(id: string): Product | undefined {
  return catalogueIndex().byId.get(id);
}

export function getProductsByCategory(categoryId: CategoryId): Product[] {
  return getProducts().filter((p) => p.categoryId === categoryId);
}

export function getCategory(id: string): Category | undefined {
  return catalogueIndex().categoryById.get(id);
}

export function getBrand(id: string): Brand | undefined {
  return catalogueIndex().brandById.get(id);
}

export function getBrandName(id: string): string {
  return getBrand(id)?.name ?? id;
}

export function getRetailer(id: string): Retailer | undefined {
  return catalogueIndex().retailerById.get(id);
}

/** Price gap used to order similar products. Unpriced products sort after priced ones. */
function priceDistance(a: Product, target: Product): number {
  if (a.startingPriceINR === null || target.startingPriceINR === null) return Number.MAX_SAFE_INTEGER;
  return Math.abs(a.startingPriceINR - target.startingPriceINR);
}

export function getSimilarProducts(product: Product, limit = 3): Product[] {
  return getProducts()
    .filter((p) => p.categoryId === product.categoryId && p.id !== product.id)
    .sort((a, b) => {
      const sameBrandA = a.brandId === product.brandId ? 1 : 0;
      const sameBrandB = b.brandId === product.brandId ? 1 : 0;
      if (sameBrandA !== sameBrandB) return sameBrandB - sameBrandA;
      return priceDistance(a, product) - priceDistance(b, product);
    })
    .slice(0, limit);
}

export function getBrandsForCategory(categoryId: CategoryId): Brand[] {
  const ids = new Set(getProductsByCategory(categoryId).map((p) => p.brandId));
  return getBrands().filter((b) => ids.has(b.id));
}
