"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { getCategories, getProducts } from "@/lib/data";
import { searchProducts } from "@/lib/search";
import { addSearchHistory, clearSearchHistory, useSearchHistory } from "@/lib/storage";
import { sendAnalyticsEvent } from "@/lib/analytics-client";
import { ProductBrowser } from "@/components/ProductBrowser";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState, SampleNotice } from "@/components/common";
import { SearchBox } from "@/components/SearchBox";

export function SearchResults() {
  const params = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const history = useSearchHistory();

  useEffect(() => {
    if (q) addSearchHistory(q);
  }, [q]);

  const hits = useMemo(() => (q ? searchProducts(q).map((h) => h.product) : []), [q]);

  useEffect(() => {
    if (q) sendAnalyticsEvent(window, { eventType: "search", path: "/search", searchQuery: q, resultCount: hits.length });
  }, [q, hits.length]);
  const popular = useMemo(() => [...getProducts()].sort((a, b) => (a.popularityRank ?? 9999) - (b.popularityRank ?? 9999)).slice(0, 3), []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{q ? `Results for “${q}”` : "Search GizMatch"}</h1>
      <div className="mt-4 max-w-2xl md:hidden">
        <SearchBox id="search-page-search" initialQuery={q} />
      </div>

      {!q && (
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="try-heading">
            <h2 id="try-heading" className="text-base font-bold">Try searching for</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {["iPhone 16", "Galaxy S25", "MacBook Air", "HP Pavilion", "Sony headphones", "PlayStation"].map((t) => (
                <li key={t}>
                  <Link href={`/search?q=${encodeURIComponent(t)}`} className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm hover:border-electric">{t}</Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="recent-heading">
            <div className="flex items-center justify-between">
              <h2 id="recent-heading" className="text-base font-bold">Recent searches</h2>
              {history.length > 0 && (
                <button type="button" onClick={clearSearchHistory} className="text-sm font-semibold text-accent hover:underline">Clear</button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Your recent searches appear here. They are stored in this browser only.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {history.map((h) => (
                  <li key={h}>
                    <Link href={`/search?q=${encodeURIComponent(h)}`} className="inline-flex min-h-10 items-center rounded-full bg-surface-2 px-4 text-sm">{h}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {q && hits.length === 0 && (
        <div className="mt-8 grid gap-6">
          <EmptyState title={`No products match “${q}”`}>
            <p>Check the spelling, try a brand or a shorter model name, or browse a category.</p>
          </EmptyState>
          <ul className="flex flex-wrap gap-2">
            {getCategories().map((c) => (
              <li key={c.id}>
                <Link href={c.path} className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm hover:border-electric">{c.name}</Link>
              </li>
            ))}
          </ul>
          <div>
            <h2 className="text-base font-bold">Popular right now</h2>
            <ul className="mt-3 grid gap-4 sm:grid-cols-3">
              {popular.map((p) => <li key={p.id}><ProductCard product={p} /></li>)}
            </ul>
          </div>
        </div>
      )}

      {q && hits.length > 0 && (
        <div className="mt-8">
          <ProductBrowser products={hits} query={q} relevance />
        </div>
      )}

      <div className="mt-10">
        <SampleNotice />
      </div>
    </div>
  );
}
