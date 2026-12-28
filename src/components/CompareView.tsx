"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { Product, SpecValue } from "@/types";
import { CATEGORY_CONFIG } from "@/lib/catalog";
import { getProducts, getBrandName, getCategory, getProductById } from "@/lib/data";
import { formatPrice, formatValue } from "@/lib/format";
import { hasVerifiedPrice } from "@/lib/public-catalogue";
import { COMPARE_LIMIT, useCompare } from "@/lib/storage";
import { ProductVisual, EmptyState, SampleNotice } from "@/components/common";
import { SaveButtons } from "@/components/ProductCard";

const HIGHER_IS_BETTER = new Set([
  "ram_gb", "storage_gb", "battery_mah", "battery_hours", "battery_wh", "battery_life_hours", "main_camera_mp",
  "refresh_hz", "max_fps", "dpi", "capacity_gb", "read_mbs", "charging_w", "display_in",
]);
const LOWER_IS_BETTER = new Set(["weight_g", "weight_kg"]);

function comparable(v: SpecValue | undefined): v is string | number | boolean {
  return v !== undefined && v !== null;
}

function rowFields(products: Product[]): { key: string; label: string; unit?: string; group: string }[] {
  const sameCategory = products.every((p) => p.categoryId === products[0].categoryId);
  if (!sameCategory) {
    return [
      { key: "__brand", label: "Brand", group: "Overview" },
      { key: "__category", label: "Category", group: "Overview" },
    ];
  }
  const config = CATEGORY_CONFIG[products[0].categoryId];
  return config.specGroups.flatMap((g) => g.fields.map((f) => ({ key: f.key, label: f.label, unit: f.unit, group: g.title })));
}

export function CompareView() {
  const { ids, remove, replace } = useCompare();
  const products = ids.map((id) => getProductById(id)).filter((p): p is Product => Boolean(p));
  const sameCategory = products.length > 0 && products.every((p) => p.categoryId === products[0].categoryId);
  const fields = useMemo(() => (products.length ? rowFields(products) : []), [products]);

  if (products.length === 0) {
    return (
      <EmptyState title="Nothing to compare yet">
        <p>Add up to {COMPARE_LIMIT} products from any category using “Add to compare”.</p>
        <Link href="/smartphones" className="mt-4 inline-flex min-h-10 items-center rounded-full bg-electric px-4 text-sm font-semibold text-white">Browse phones</Link>
      </EmptyState>
    );
  }

  const valueOf = (p: Product, key: string): SpecValue | undefined => {
    if (key === "__brand") return getBrandName(p.brandId);
    if (key === "__category") return getCategory(p.categoryId)?.name;
    return p.specs[key];
  };

  // "Best value" indicators on numeric rows, and differences highlighting.
  const bestFor = (key: string): number | null => {
    if (products.length < 2) return null;
    const vals = products.map((p) => valueOf(p, key));
    if (!vals.every((v) => typeof v === "number")) return null;
    const nums = vals as number[];
    // A tie has no winner: marking one product "Best" would be arbitrary.
    const target = HIGHER_IS_BETTER.has(key) ? Math.max(...nums) : LOWER_IS_BETTER.has(key) ? Math.min(...nums) : null;
    if (target === null || nums.filter((n) => n === target).length !== 1) return null;
    return nums.indexOf(target);
  };

  const differs = (key: string): boolean => {
    const vals = products.map((p) => JSON.stringify(valueOf(p, key) ?? null));
    return new Set(vals).size > 1;
  };

  // Only a verified price can be the best value. No badge when no price is verified, and none on a tie.
  const pricedIndexes = products.flatMap((p, i) => (hasVerifiedPrice(p) && p.startingPriceINR !== null ? [i] : []));
  const lowestPrice = pricedIndexes.length ? Math.min(...pricedIndexes.map((i) => products[i].startingPriceINR as number)) : null;
  const cheapestWinners = pricedIndexes.filter((i) => products[i].startingPriceINR === lowestPrice);
  const cheapest = cheapestWinners.length === 1 ? cheapestWinners[0] : null;
  const differences = fields.filter((f) => differs(f.key)).length;

  return (
    <div className="grid gap-6">
      {!sameCategory && (
        <p role="status" className="rounded-xl bg-violet/10 px-4 py-3 text-sm">
          You are comparing products from different categories. Only shared overview fields are shown. Compare within one category for full specifications.
        </p>
      )}
      <p className="text-sm text-muted">
        {differences} {differences === 1 ? "specification differs" : "specifications differ"} between these products. Differences are highlighted.
        {products.length < COMPARE_LIMIT && ` You can add ${COMPARE_LIMIT - products.length} more.`}
      </p>

      <div className="-mx-4 overflow-x-auto px-4 pb-2">
        <table className="min-w-max border-collapse text-sm">
          <caption className="sr-only">Side-by-side comparison of selected products</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-page p-3 text-left text-xs font-semibold uppercase tracking-wide text-muted">Product</th>
              {products.map((p) => (
                <th key={p.id} scope="col" className="border-b border-line bg-page p-3 text-left align-top">
                  <div className="grid gap-3">
                    <ProductVisual product={p} size="sm" />
                    <Link href={`/product/${p.slug}`} className="font-semibold leading-snug hover:text-accent hover:underline">{p.name}</Link>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => remove(p.id)} className="min-h-9 rounded-full border border-line px-3 text-xs font-semibold hover:border-red-500">Remove</button>
                      <SaveButtons product={p} compact />
                    </div>
                    <ReplaceSelect current={p} onReplace={(newId) => replace(p.id, newId)} exclude={ids} />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-page p-3 text-left font-semibold">Price</th>
              {products.map((p, i) => (
                <td key={p.id} className="border-b border-line p-3">
                  <p className="text-lg font-bold">{formatPrice(p)}</p>
                  {i === cheapest && products.length > 1 && (
                    <span className="mt-1 inline-block rounded-full bg-mint/15 px-2 py-0.5 text-xs font-semibold text-success">Best value on price</span>
                  )}
                  <p className="mt-1 text-xs text-muted">{hasVerifiedPrice(p) ? "Verified starting price" : "Not verified yet"}</p>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-page p-3 text-left font-semibold">Pros</th>
              {products.map((p) => (
                <td key={p.id} className="border-b border-line p-3">
                  <ul className="space-y-1">{p.pros.map((x) => <li key={x}>+ {x}</li>)}</ul>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-page p-3 text-left font-semibold">Cons</th>
              {products.map((p) => (
                <td key={p.id} className="border-b border-line p-3">
                  <ul className="space-y-1">{p.cons.map((x) => <li key={x}>− {x}</li>)}</ul>
                </td>
              ))}
            </tr>
            {fields.map((f) => {
              const diff = differs(f.key);
              const best = bestFor(f.key);
              return (
                <tr key={f.key}>
                  <th scope="row" className="sticky left-0 z-10 bg-page p-3 text-left">
                    <span className="block font-medium">{f.label}</span>
                    <span className="block text-[11px] text-muted">{f.group}</span>
                  </th>
                  {products.map((p, i) => {
                    const v = valueOf(p, f.key);
                    return (
                      <td
                        key={p.id}
                        className={`border-b border-line p-3 ${diff ? "bg-electric/5" : ""}`}
                        aria-label={`${f.label}: ${formatValue(v, f.unit)}`}
                      >
                        {comparable(v) || v === null ? (
                          <span className={v === null ? "text-muted" : ""}>{v === null || v === undefined ? "Not in dataset" : formatValue(v, f.unit)}</span>
                        ) : (
                          <span className="text-muted">Not in dataset</span>
                        )}
                        {best === i && <span className="ml-2 rounded-full bg-mint/15 px-2 py-0.5 text-[11px] font-semibold text-success">Best</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <SampleNotice />
    </div>
  );
}

function ReplaceSelect({ current, onReplace, exclude }: { current: Product; onReplace: (id: string) => void; exclude: string[] }) {
  const options = getProducts().filter((p) => p.categoryId === current.categoryId && p.id !== current.id && !exclude.includes(p.id));
  if (options.length === 0) return null;
  return (
    <label className="grid gap-1 text-xs text-muted">
      Replace with
      <select
        className="min-h-9 rounded-lg border border-line bg-surface px-2 text-xs text-ink"
        value=""
        onChange={(e) => {
          if (e.target.value) onReplace(e.target.value);
        }}
      >
        <option value="">Choose a product</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.name}</option>
        ))}
      </select>
    </label>
  );
}
