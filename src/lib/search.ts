import type { CategoryId, Product } from "@/types";
import { getBrands, getCategories, getBrandName, getProducts } from "@/lib/data";

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9.+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenise(query: string): string[] {
  return normalise(query).split(" ").filter(Boolean);
}

/** Classic Levenshtein distance, used for typo tolerance on short tokens. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

interface IndexedProduct {
  product: Product;
  /** Fields by weight: name/model/keywords are strongest. */
  strong: string[];
  medium: string[];
  weak: string[];
  words: string[];
}

function specText(p: Product): string[] {
  return Object.values(p.specs)
    .filter((v): v is string => typeof v === "string")
    .map(normalise);
}

let indexCache: { source: unknown; products: Product[]; index: IndexedProduct[] } | null = null;

/** The search index for the catalogue currently shown. Rebuilt only when the catalogue changes. */
function searchIndex(): IndexedProduct[] {
  const products = getProducts();
  if (indexCache && indexCache.products === products) return indexCache.index;
  const index = buildIndex(products);
  indexCache = { source: products, products, index };
  return index;
}

function buildIndex(products: Product[]): IndexedProduct[] {
  return products.map((p) => {
  const strong = [normalise(p.name), normalise(p.model), ...p.keywords.map(normalise), normalise(getBrandName(p.brandId))];
  const category = getCategories().find((c) => c.id === p.categoryId);
  const medium = [category ? normalise(category.name) : "", ...specText(p)];
  const weak = [normalise(p.overview)];
  const words = strong.join(" ").split(" ").filter((w) => w.length >= 3);
  return { product: p, strong, medium, weak, words };
  });
}

export interface SearchHit {
  product: Product;
  score: number;
}

/**
 * Searches the local product dataset. Every query token must match at least one field,
 * either directly or (for tokens of 4+ characters) with a one-letter typo tolerance.
 */
export function searchProducts(query: string, categoryId?: CategoryId): SearchHit[] {
  const tokens = tokenise(query);
  if (!tokens.length) return [];
  const hits: SearchHit[] = [];
  for (const item of searchIndex()) {
    if (categoryId && item.product.categoryId !== categoryId) continue;
    let total = 0;
    let allMatched = true;
    for (const token of tokens) {
      let best = 0;
      if (item.strong.some((f) => f.includes(token))) best = 10;
      else if (item.medium.some((f) => f.includes(token))) best = 5;
      else if (item.weak.some((f) => f.includes(token))) best = 2;
      else if (token.length >= 4) {
        const fuzzy = item.words.some((w) => w.length >= 4 && levenshtein(w, token) <= (token.length >= 7 ? 2 : 1));
        if (fuzzy) best = 3;
      }
      if (best === 0) {
        allMatched = false;
        break;
      }
      total += best;
    }
    if (allMatched) {
      if (normalise(item.product.name).startsWith(normalise(query))) total += 5;
      hits.push({ product: item.product, score: total });
    }
  }
  return hits.sort((a, b) => b.score - a.score || (a.product.popularityRank ?? 9999) - (b.product.popularityRank ?? 9999));
}

export interface Suggestion {
  type: "product" | "brand" | "category";
  label: string;
  href: string;
  sublabel?: string;
}

/** Autocomplete suggestions: a few products, brands and categories matching the typed text. */
export function getSuggestions(query: string, limit = 8): Suggestion[] {
  const q = normalise(query);
  if (q.length < 2) return [];
  const out: Suggestion[] = [];
  for (const hit of searchProducts(query).slice(0, 5)) {
    out.push({
      type: "product",
      label: hit.product.name,
      href: `/product/${hit.product.slug}`,
      sublabel: getCategories().find((c) => c.id === hit.product.categoryId)?.name,
    });
  }
  for (const b of getBrands()) {
    if (normalise(b.name).includes(q) && out.length < limit) {
      out.push({ type: "brand", label: b.name, href: `/search?q=${encodeURIComponent(b.name)}`, sublabel: "Brand" });
    }
  }
  for (const c of getCategories()) {
    if (normalise(c.name).includes(q) && out.length < limit) {
      out.push({ type: "category", label: c.name, href: c.path, sublabel: "Category" });
    }
  }
  return out.slice(0, limit);
}

export const HISTORY_KEY = "gizmatch:search-history";
