import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchResults } from "@/components/SearchResults";

export const metadata: Metadata = {
  title: "Search",
  description: "Search GizMatch by product name, brand, model number, category or specification.",
  robots: { index: false, follow: true },
};

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10 text-sm text-muted">Loading search…</div>}>
      <SearchResults />
    </Suspense>
  );
}
