"use client";

import { useMemo, useState } from "react";
import type { CategoryId, Product } from "@/types";
import { CATEGORY_CONFIG, SORT_OPTIONS, type SortValue } from "@/lib/catalog";
import { applyFilters, activeFilterChips, EMPTY_FILTERS, removeChip, sortProducts, type FilterState } from "@/lib/filters";
import { searchProducts } from "@/lib/search";
import { ProductCard } from "@/components/ProductCard";
import { FilterControls } from "@/components/FilterPanel";
import { hasAnyVerifiedPrice } from "@/lib/public-catalogue";
import { EmptyState } from "@/components/common";

type SortOrRelevance = SortValue | "relevance";

interface Props {
  products: Product[];
  categoryId?: CategoryId;
  /** Optional text query applied before filters (used by the search page and category search). */
  query?: string;
  /** Show a search input inside the browser (category pages). */
  showSearch?: boolean;
  /** Whether to show the Relevance sort (search results). */
  relevance?: boolean;
}

export function ProductBrowser({ products, categoryId, query = "", showSearch = false, relevance = false }: Props) {
  const [text, setText] = useState("");
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortOrRelevance>(relevance ? "relevance" : "popularity");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const config = categoryId ? CATEGORY_CONFIG[categoryId] : undefined;
  const defs = config?.filters ?? [];
  const brandIds = useMemo(() => [...new Set(products.map((p) => p.brandId))], [products]);
  // Price controls appear only when at least one product has a verified price.
  const priceAvailable = useMemo(() => hasAnyVerifiedPrice(products), [products]);
  const sortOptions = useMemo(
    () => SORT_OPTIONS.filter((o) => priceAvailable || !o.value.startsWith("price-")),
    [priceAvailable]
  );

  const effectiveQuery = (showSearch ? text : query).trim();

  const results = useMemo(() => {
    let list: Product[];
    if (effectiveQuery) {
      const hits = searchProducts(effectiveQuery, categoryId);
      const allowed = new Set(products.map((p) => p.id));
      list = hits.map((h) => h.product).filter((p) => allowed.has(p.id));
    } else {
      list = products;
    }
    list = applyFilters(list, filters, defs);
    if (sort !== "relevance") list = sortProducts(list, sort);
    return list;
  }, [effectiveQuery, categoryId, products, filters, sort, defs]);

  const chips = activeFilterChips(filters, defs);
  const activeCount = chips.length;

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_1fr] lg:gap-8">
      {/* Desktop filter sidebar */}
      <aside aria-label="Filters" className="hidden lg:block">
        <div className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-auto rounded-2xl border border-line bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Filters</h2>
            {activeCount > 0 && (
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="text-sm font-semibold text-accent hover:underline">
                Clear all
              </button>
            )}
          </div>
          <FilterControls state={filters} onChange={setFilters} definitions={defs} brandIds={brandIds} budgetAvailable={priceAvailable} />
        </div>
      </aside>

      <section aria-labelledby="results-heading" className="min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 id="results-heading" className="text-lg font-bold">
              {results.length} {results.length === 1 ? "product" : "products"}
              {effectiveQuery && <span className="font-normal text-muted"> for “{effectiveQuery}”</span>}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-controls="mobile-filters"
              aria-expanded={drawerOpen}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold lg:hidden"
            >
              Filters{activeCount > 0 ? ` (${activeCount})` : ""}
            </button>
            <label htmlFor="sort" className="sr-only">Sort products</label>
            <select
              id="sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOrRelevance)}
              className="min-h-10 rounded-full border border-line bg-page px-4 text-sm"
            >
              {relevance && <option value="relevance">Best match</option>}
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>

        {showSearch && (
          <div className="mt-4">
            <label htmlFor="category-search" className="sr-only">Search within this category</label>
            <input
              id="category-search"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search within this category: brand, model, spec…"
              className="min-h-11 w-full rounded-full border border-line bg-surface px-4 text-sm placeholder:text-muted focus:border-electric focus:outline-none"
            />
          </div>
        )}

        {chips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Active filters">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setFilters((s) => removeChip(s, c.key))}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-electric/10 px-3 text-xs font-semibold text-accent hover:bg-electric/20"
                aria-label={`Remove filter ${c.label}`}
              >
                {c.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="text-xs font-semibold text-muted hover:text-ink hover:underline">
              Clear all
            </button>
          </div>
        )}

        <div className="mt-6">
          {results.length === 0 ? (
            <EmptyState title="No products match these filters">
              <p>Try widening your budget, removing a brand, or clearing a filter.</p>
              {filters.ratedOnly && <p className="mt-2">Verified ratings are not yet available for most products in this version.</p>}
              <button type="button" onClick={() => { setFilters(EMPTY_FILTERS); setText(""); }} className="mt-4 min-h-10 rounded-full bg-electric px-4 text-sm font-semibold text-white">
                Reset filters
              </button>
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((p) => (
                <li key={p.id}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filters" id="mobile-filters">
          <button type="button" className="absolute inset-0 bg-navy/60" aria-label="Close filters" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-3xl bg-page shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-base font-bold">Filters</h2>
              <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-10 rounded-full px-3 text-sm font-semibold text-accent">Done</button>
            </div>
            <div className="overflow-auto px-5 py-5">
              <FilterControls state={filters} onChange={setFilters} definitions={defs} brandIds={brandIds} budgetAvailable={priceAvailable} />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-4">
              <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="min-h-11 text-sm font-semibold text-muted hover:text-ink">Clear all</button>
              <button type="button" onClick={() => setDrawerOpen(false)} className="min-h-11 flex-1 rounded-full bg-electric text-sm font-semibold text-white">
                Show {results.length} {results.length === 1 ? "product" : "products"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
