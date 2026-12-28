/**
 * Search, filter and sort for the administrator's product list. Pure functions, so the rules are tested without a
 * database. The list itself comes from the server (listCatalogueProducts); this only narrows and orders it.
 */
import type { AdminProductSummary } from "@/server/catalogue-admin";

export const SORT_KEYS = ["name", "launched", "brand", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface ProductListQuery {
  q: string;
  brand: string;
  publication: string;
  sort: SortKey;
}

/** Reads the query string. Unknown values fall back to "no filter" rather than failing the page. */
export function parseProductListQuery(params: Record<string, string | string[] | undefined>): ProductListQuery {
  const one = (key: string) => {
    const v = params[key];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const sort = (SORT_KEYS as readonly string[]).includes(one("sort")) ? (one("sort") as SortKey) : "name";
  return {
    q: one("q").trim().slice(0, 100),
    brand: one("brand").trim().slice(0, 60),
    publication: one("publication").trim().slice(0, 20),
    sort,
  };
}

export function filterAndSortProducts(products: AdminProductSummary[], query: ProductListQuery): AdminProductSummary[] {
  const needle = query.q.toLowerCase();
  const filtered = products.filter((p) => {
    if (query.brand && p.brandName !== query.brand) return false;
    if (query.publication && p.publicationStatus !== query.publication) return false;
    if (needle) {
      const haystack = `${p.name} ${p.model} ${p.slug} ${p.brandName}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
  const byName = (a: AdminProductSummary, b: AdminProductSummary) => a.name.localeCompare(b.name);
  const sorted = [...filtered];
  switch (query.sort) {
    case "launched":
      sorted.sort((a, b) => b.launchedOn.localeCompare(a.launchedOn) || byName(a, b));
      break;
    case "brand":
      sorted.sort((a, b) => a.brandName.localeCompare(b.brandName) || byName(a, b));
      break;
    case "status":
      sorted.sort((a, b) => a.publicationStatus.localeCompare(b.publicationStatus) || byName(a, b));
      break;
    default:
      sorted.sort(byName);
  }
  return sorted;
}
