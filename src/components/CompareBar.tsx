"use client";

import Link from "next/link";
import { getProductById } from "@/lib/data";
import { COMPARE_LIMIT, useCompare } from "@/lib/storage";

export function CompareBar() {
  const { ids, remove, clear } = useCompare();
  if (ids.length === 0) return null;
  const products = ids.map((id) => getProductById(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  return (
    <div role="region" aria-label="Products selected for comparison" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-page/95 shadow-2xl backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex items-center justify-between gap-2 sm:contents">
          <p className="text-sm font-semibold">Compare ({ids.length}/{COMPARE_LIMIT})</p>
          <div className="flex items-center gap-2 sm:order-last">
            <button type="button" onClick={clear} className="min-h-10 rounded-full px-3 text-sm text-muted hover:text-ink">Clear</button>
            <Link
              href="/compare"
              className={`inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold text-white ${ids.length < 2 ? "pointer-events-none bg-muted/60" : "bg-electric hover:bg-electric/90"}`}
              aria-disabled={ids.length < 2}
              tabIndex={ids.length < 2 ? -1 : undefined}
            >
              {ids.length < 2 ? "Add one more" : "Compare now"}
            </Link>
          </div>
        </div>
        {/* Names wrap onto more lines rather than being cut off or scrolled out of view. */}
        <ul className="flex min-w-0 flex-wrap gap-2 sm:flex-1">
          {products.map((p) => (
            <li key={p.id} className="flex max-w-full items-center gap-1 rounded-2xl bg-surface-2 py-1 pl-3 pr-1 text-xs">
              <span className="min-w-0 break-words">{p.name}</span>
              <button
                type="button"
                onClick={() => remove(p.id)}
                aria-label={`Remove ${p.name} from comparison`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-line"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
