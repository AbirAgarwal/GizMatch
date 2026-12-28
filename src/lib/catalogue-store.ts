/**
 * The catalogue the website is showing right now.
 *
 * The root layout fills this store on the server from the database-backed loader (with the bundled snapshot as the
 * documented fallback), and the CatalogueProvider fills it on the client from the same data passed as props. Pages,
 * components and helpers then read it through src/lib/data.ts, so the whole site shows one consistent catalogue.
 *
 * The initial value is the bundled snapshot. It is used only until the layout or provider sets the live catalogue,
 * and by code that runs outside the layout, such as unit tests.
 */
import snapshot from "@/generated/catalog.snapshot.json";
import type { Brand, Category, Product, Retailer } from "@/types";

export type CatalogueSource = "database" | "bundled";

export interface ActiveCatalogue {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  retailers: Retailer[];
  source: CatalogueSource;
}

export interface CatalogueIndex {
  byId: Map<string, Product>;
  bySlug: Map<string, Product>;
  brandById: Map<string, Brand>;
  categoryById: Map<string, Category>;
  retailerById: Map<string, Retailer>;
}

function indexOf(c: ActiveCatalogue): CatalogueIndex {
  return {
    byId: new Map(c.products.map((p) => [p.id, p])),
    bySlug: new Map(c.products.map((p) => [p.slug, p])),
    brandById: new Map(c.brands.map((b) => [b.id, b])),
    categoryById: new Map(c.categories.map((x) => [x.id, x])),
    retailerById: new Map(c.retailers.map((r) => [r.id, r])),
  };
}

let active: ActiveCatalogue = {
  products: snapshot.products as unknown as Product[],
  categories: snapshot.categories as Category[],
  brands: snapshot.brands as Brand[],
  retailers: snapshot.retailers as Retailer[],
  source: "bundled",
};
let index: CatalogueIndex = indexOf(active);

/** Replaces the live catalogue. Identical references are ignored, so repeated renders cost nothing. */
export function setActiveCatalogue(next: ActiveCatalogue): void {
  if (next === active) return;
  active = next;
  index = indexOf(next);
}

export function activeCatalogue(): ActiveCatalogue {
  return active;
}

export function catalogueIndex(): CatalogueIndex {
  return index;
}
