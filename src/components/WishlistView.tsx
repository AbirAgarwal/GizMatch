"use client";

import Link from "next/link";
import { getProductById } from "@/lib/data";
import { useWishlist } from "@/lib/storage";
import { ProductCard } from "@/components/ProductCard";
import { EmptyState } from "@/components/common";

export function WishlistView() {
  const { ids, toggle } = useWishlist();
  const items = ids.map((id) => getProductById(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));

  if (items.length === 0) {
    return (
      <EmptyState title="Your wishlist is empty">
        <p>Save products with the heart button on any product card or detail page.</p>
        <Link href="/smartphones" className="mt-4 inline-flex min-h-10 items-center rounded-full bg-electric px-4 text-sm font-semibold text-white">
          Browse products
        </Link>
      </EmptyState>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{items.length} saved {items.length === 1 ? "item" : "items"}</p>
        <button type="button" onClick={() => ids.forEach((id) => toggle(id))} className="text-sm font-semibold text-muted hover:text-ink hover:underline">
          Clear wishlist
        </button>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((p) => (
          <li key={p.id} className="relative">
            <ProductCard product={p} />
            <button
              type="button"
              onClick={() => toggle(p.id)}
              className="absolute right-6 top-6 rounded-full bg-page/90 px-3 py-1 text-xs font-semibold text-red-600 shadow hover:bg-page dark:text-red-400"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
