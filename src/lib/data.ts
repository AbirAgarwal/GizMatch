import categoriesJson from "@/data/categories.json";
import brandsJson from "@/data/brands.json";
import retailersJson from "@/data/retailers.json";
import locationsJson from "@/data/locations.json";
import smartphonesJson from "@/data/products/smartphones.json";
import laptopsJson from "@/data/products/laptops.json";
import tabletsJson from "@/data/products/tablets.json";
import smartwatchesJson from "@/data/products/smartwatches.json";
import audioJson from "@/data/products/audio.json";
import gamingJson from "@/data/products/gaming.json";
import accessoriesJson from "@/data/products/accessories.json";
import type {
  Brand,
  Category,
  CategoryId,
  Location,
  Product,
  Retailer,
  RetailerListing,
} from "@/types";

export const CATEGORIES = categoriesJson as Category[];
export const BRANDS = brandsJson as Brand[];
export const RETAILERS = retailersJson as Retailer[];
export const LOCATIONS = locationsJson as Location[];

const RAW_PRODUCTS = [
  ...(smartphonesJson as unknown as Product[]),
  ...(laptopsJson as unknown as Product[]),
  ...(tabletsJson as unknown as Product[]),
  ...(smartwatchesJson as unknown as Product[]),
  ...(audioJson as unknown as Product[]),
  ...(gamingJson as unknown as Product[]),
  ...(accessoriesJson as unknown as Product[]),
];

/** Retailer listings are built from `retailerIds`. Prices are not captured yet, so none are invented. */
export function buildRetailerListings(product: Product): RetailerListing[] {
  return product.retailerIds
    .map((id) => RETAILERS.find((r) => r.id === id))
    .filter((r): r is Retailer => Boolean(r))
    .map((r) => ({
      retailerId: r.id,
      price: null,
      offer: null,
      availability: "unknown" as const,
      delivery: null,
      lastUpdated: product.dataCompiledOn,
      url: null,
    }));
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

export function getSimilarProducts(product: Product, limit = 3): Product[] {
  return PRODUCTS.filter((p) => p.categoryId === product.categoryId && p.id !== product.id)
    .sort((a, b) => {
      const sameBrandA = a.brandId === product.brandId ? 1 : 0;
      const sameBrandB = b.brandId === product.brandId ? 1 : 0;
      if (sameBrandA !== sameBrandB) return sameBrandB - sameBrandA;
      return Math.abs(a.startingPriceINR - product.startingPriceINR) - Math.abs(b.startingPriceINR - product.startingPriceINR);
    })
    .slice(0, limit);
}

export function getBrandsForCategory(categoryId: CategoryId): Brand[] {
  const ids = new Set(getProductsByCategory(categoryId).map((p) => p.brandId));
  return BRANDS.filter((b) => ids.has(b.id));
}
