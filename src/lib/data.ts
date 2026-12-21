/**
 * Catalogue data comes from src/generated/catalog.snapshot.json, which is written at build
 * time from the Supabase database (scripts/catalog/export-snapshot.ts). The page code is
 * unchanged: these exports keep the same names and types as before.
 */
import snapshot from "@/generated/catalog.snapshot.json";
import locationsJson from "@/data/locations.json";
import type {
  Brand,
  Category,
  CategoryId,
  Location,
  Product,
  Retailer,
  RetailerListing,
} from "@/types";

export const CATEGORIES = snapshot.categories as Category[];
export const BRANDS = snapshot.brands as Brand[];
export const RETAILERS = snapshot.retailers as Retailer[];
export const LOCATIONS = locationsJson as Location[];

const RAW_PRODUCTS = snapshot.products as unknown as Product[];

/** Build retailer links using verified product URLs where available,
 * otherwise open a search for this specific product model.
 * Prices and availability are not invented.
 */
export function buildRetailerListings(product: Product): RetailerListing[] {
  return product.retailerIds
    .map((id) => RETAILERS.find((r) => r.id === id))
    .filter((r): r is Retailer => Boolean(r))
    .map((r) => {
      const query = encodeURIComponent(`${product.name} ${product.model}`);
      const searchUrls: Record<string, string> = {
        "amazon-in": `https://www.amazon.in/s?k=${query}`,
        flipkart: `https://www.flipkart.com/search?q=${query}`,
        croma: `https://www.croma.com/searchB?q=${query}`,
        "reliance-digital": `https://www.reliancedigital.in/search?q=${query}`,
      };
      const verifiedUrl = product.retailerRatings?.find(
        (rating) => rating.retailerId === r.id
      )?.productUrl;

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

export const PRODUCTS: Product[] = RAW_PRODUCTS;

const byId = new Map(PRODUCTS.map((p) => [p.id, p]));
const bySlug = new Map(PRODUCTS.map((p) => [p.slug, p]));

export function getProductBySlug(slug: string): Product | undefined {
  return bySlug.get(slug);
}

export function getProductById(id: string): Product | undefined {
  return byId.get(id);
}

export function getProductsByCategory(categoryId: CategoryId): Product[] {
  return PRODUCTS.filter((p) => p.categoryId === categoryId);
}

export function getCategory(id: string): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function getBrand(id: string): Brand | undefined {
  return BRANDS.find((b) => b.id === id);
}

export function getBrandName(id: string): string {
  return getBrand(id)?.name ?? id;
}

export function getRetailer(id: string): Retailer | undefined {
  return RETAILERS.find((r) => r.id === id);
}

/** Price gap used to order similar products. Unpriced products sort after priced ones. */
function priceDistance(a: Product, target: Product): number {
  if (a.startingPriceINR === null || target.startingPriceINR === null) return Number.MAX_SAFE_INTEGER;
  return Math.abs(a.startingPriceINR - target.startingPriceINR);
}

export function getSimilarProducts(product: Product, limit = 3): Product[] {
  return PRODUCTS.filter((p) => p.categoryId === product.categoryId && p.id !== product.id)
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
  return BRANDS.filter((b) => ids.has(b.id));
}
