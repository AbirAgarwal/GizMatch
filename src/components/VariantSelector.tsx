"use client";

import { useState } from "react";
import { RetailerLink } from "@/components/RetailerLink";
import { formatINR } from "@/lib/format";

export interface VariantOption {
  label: string;
  priceINR: number | null;
}

export interface VariantRetailerLink {
  retailerId: string;
  retailerName: string;
  url: string;
}

/**
 * Lets the visitor choose one exact variant. The retailer links below it search for that variant only.
 * Prices are shown only when verified; otherwise the variant is listed as "Price not verified".
 */
export function VariantSelector({
  productSlug,
  variants,
  linksByVariant,
}: {
  productSlug: string;
  variants: VariantOption[];
  linksByVariant: Record<string, VariantRetailerLink[]>;
}) {
  const [selected, setSelected] = useState(0);
  const variant = variants[selected];
  const links = linksByVariant[variant.label] ?? [];

  return (
    <section aria-labelledby="variants" className="mt-6">
      <h2 id="variants" className="text-sm font-bold">Choose a variant</h2>

      <div role="group" aria-label="Variants" className="mt-2 grid gap-2 sm:grid-cols-2">
        {variants.map((v, index) => (
          <button
            key={v.label}
            type="button"
            aria-pressed={index === selected}
            onClick={() => setSelected(index)}
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm ${
              index === selected ? "border-electric bg-surface-2" : "border-line hover:border-accent"
            }`}
          >
            <span>{v.label}</span>
            <span className="font-semibold">{v.priceINR === null ? "Price not verified" : formatINR(v.priceINR)}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-line p-4" aria-live="polite">
        <p className="text-sm font-semibold">Selected: {variant.label}</p>
        <p className="mt-1 text-xs text-muted">Retailer links search for this exact variant. They do not show a price or stock.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {links.map((l) => (
            <li key={l.retailerId}>
              <RetailerLink
                href={l.url}
                productSlug={productSlug}
                retailerSlug={l.retailerId}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-full border border-line px-4 text-sm font-semibold hover:border-electric hover:text-accent"
              >
                Find {variant.label} on {l.retailerName}
              </RetailerLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
