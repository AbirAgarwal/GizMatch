"use client";

import Link from "next/link";
import type { Product, SpecValue } from "@/types";
import { formatPrice } from "@/lib/format";
import { hasVerifiedPrice } from "@/lib/public-catalogue";
import { getBrandName, getCategory } from "@/lib/data";
import { useCompare, useWishlist } from "@/lib/storage";
import { sendAnalyticsEvent } from "@/lib/analytics-client";
import { HeartIcon } from "@/components/icons";
import { ProductVisual, Stars } from "@/components/common";

const HIGHLIGHTS: Record<string, { key: string; label: (v: SpecValue) => string }[]> = {
  smartphones: [
    { key: "processor", label: (v) => String(v) },
    { key: "ram_gb", label: (v) => `${v} GB RAM` },
    { key: "battery_mah", label: (v) => `${v} mAh` },
  ],
  laptops: [
    { key: "processor", label: (v) => String(v) },
    { key: "ram_gb", label: (v) => `${v} GB RAM` },
    { key: "storage_gb", label: (v) => (Number(v) >= 1000 ? "1 TB SSD" : `${v} GB SSD`) },
  ],
  tablets: [
    { key: "processor", label: (v) => String(v) },
    { key: "display_in", label: (v) => `${v} in` },
    { key: "storage_gb", label: (v) => `${v} GB` },
  ],
  smartwatches: [
    { key: "battery_life_hours", label: (v) => (Number(v) >= 48 ? `${Math.round(Number(v) / 24)} day battery` : `${v} h battery`) },
    { key: "display_in", label: (v) => `${v} in display` },
    { key: "compatibility", label: (v) => `Works with ${v}` },
  ],
  audio: [
    { key: "type", label: (v) => String(v) },
    { key: "battery_hours", label: (v) => `${v} h battery` },
    { key: "anc", label: (v) => (v ? "Noise cancelling" : "No ANC") },
  ],
  gaming: [
    { key: "console_type", label: (v) => String(v) },
    { key: "storage_gb", label: (v) => (Number(v) >= 1000 ? "1 TB" : `${v} GB`) },
    { key: "max_resolution", label: (v) => String(v) },
  ],
  accessories: [
    { key: "type", label: (v) => String(v) },
    { key: "connectivity", label: (v) => String(v) },
    { key: "capacity_gb", label: (v) => (v ? `${Number(v) >= 1000 ? "1 TB" : `${v} GB`}` : "") },
  ],
};

export function SpecHighlights({ product }: { product: Product }) {
  const items = (HIGHLIGHTS[product.categoryId] ?? []).flatMap((h) => {
    const v = product.specs[h.key];
    if (v === null || v === undefined || v === "" || v === false) return [];
    return [h.label(v)];
  });
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5">
      {items.slice(0, 3).map((item) => (
        <li key={item} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-ink">{item}</li>
      ))}
    </ul>
  );
}

export function SaveButtons({ product, compact = false }: { product: Product; compact?: boolean }) {
  const wishlist = useWishlist();
  const compare = useCompare();
  const inCompare = compare.has(product.id);
  const saved = wishlist.has(product.id);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => {
          const wasIn = inCompare;
          const r = compare.toggle(product.id);
          if (!r.ok && r.message) window.alert(r.message);
          else if (!wasIn && r.ok) sendAnalyticsEvent(window, { eventType: "compare_add", productSlug: product.slug });
        }}
        aria-pressed={inCompare}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
          inCompare ? "border-electric bg-electric text-white" : "border-line text-ink hover:border-electric"
        }`}
      >
        {inCompare ? "Added to compare" : compact ? "Compare" : "Add to compare"}
      </button>
      <button
        type="button"
        onClick={() => {
          if (!saved) sendAnalyticsEvent(window, { eventType: "wishlist_add", productSlug: product.slug });
          wishlist.toggle(product.id);
        }}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-2.5 transition-colors ${
          saved ? "border-violet bg-violet text-white" : "border-line text-ink hover:border-violet hover:text-accent2"
        }`}
      >
        <HeartIcon filled={saved} className="h-4 w-4" />
        {!compact && <span className="ml-1.5 text-xs font-semibold">{saved ? "Saved" : "Save"}</span>}
      </button>
    </div>
  );
}

export function ProductCard({ product }: { product: Product }) {
  const category = getCategory(product.categoryId);
  return (
    <article className="group flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-shadow hover:shadow-lg hover:shadow-electric/10">
      <Link href={`/product/${product.slug}`} className="block" tabIndex={-1} aria-hidden="true">
        <ProductVisual product={product} />
      </Link>
      <div className="mt-4 flex flex-1 flex-col">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {getBrandName(product.brandId)}
          {category ? ` · ${category.shortName}` : ""}
        </p>
        <h3 className="mt-1 text-base font-semibold leading-snug text-ink">
          <Link href={`/product/${product.slug}`} className="hover:text-accent hover:underline">
            {product.name}
          </Link>
        </h3>
        <SpecHighlights product={product} />
        <div className="mt-auto pt-4">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-xs text-muted">{hasVerifiedPrice(product) ? "From (verified price)" : "Price"}</p>
              <p className="text-lg font-bold text-ink">{formatPrice(product)}</p>
            </div>
            <Stars rating={product.verifiedRating} />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Link href={`/product/${product.slug}`} className="text-sm font-semibold text-accent hover:underline">
              View details
            </Link>
            <SaveButtons product={product} compact />
          </div>
        </div>
      </div>
    </article>
  );
}
