import Link from "next/link";
import type { CategoryId, RecommendationResult } from "@/types";
import { getProducts, getBrandName } from "@/lib/data";
import { formatINR, formatPrice } from "@/lib/format";
import { hasVerifiedPrice } from "@/lib/public-catalogue";
import { SaveButtons } from "@/components/ProductCard";
import { ProductVisual } from "@/components/common";

export function RecommendationResults({ result, categoryId }: { result: RecommendationResult; categoryId: CategoryId }) {
  void categoryId;
  if (!result.ok) {
    return (
      <div role="status" className="rounded-2xl border border-line bg-page p-6">
        <h2 className="text-lg font-bold">No matches for this budget</h2>
        <p className="mt-2 text-sm text-muted">{result.message}</p>
      </div>
    );
  }
  return (
    <section aria-labelledby="matches-heading">
      <h2 id="matches-heading" className="text-xl font-bold">Your best matches</h2>
      {result.message && (
        <p role="status" className="mt-2 rounded-xl bg-violet/10 px-4 py-3 text-sm text-ink">{result.message}</p>
      )}
      <ol className="mt-5 grid gap-5">
        {result.results.map((r, i) => {
          const p = getProducts().find((x) => x.id === r.productId);
          if (!p) return null;
          return (
            <li key={r.productId} className="grid gap-4 rounded-2xl border border-line bg-page p-4 sm:grid-cols-[13rem_1fr] sm:p-5">
              <div>
                <ProductVisual product={p} size="sm" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Match #{i + 1} · {getBrandName(p.brandId)}</p>
                    <h3 className="text-lg font-bold leading-snug">{p.name}</h3>
                    <p className="text-sm text-muted">{hasVerifiedPrice(p) ? `From ${formatINR(p.startingPriceINR)} (verified price)` : "Price not verified"}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-bold text-accent" aria-label={`${r.matchPercent} percent match`}>{r.matchPercent}%</p>
                    <p className="text-xs text-muted">match</p>
                  </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                  <div className="h-full rounded-full bg-gradient-to-r from-electric to-violet" style={{ width: `${r.matchPercent}%` }} />
                </div>

                {r.why.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-sm font-semibold">Why it matches</h4>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
                      {r.why.map((w) => <li key={w}>{w}</li>)}
                    </ul>
                  </div>
                )}

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <h4 className="text-sm font-semibold text-success">Strengths</h4>
                    {r.strengths.length ? (
                      <ul className="mt-1 space-y-0.5 text-sm">{r.strengths.map((s) => <li key={s}>+ {s}</li>)}</ul>
                    ) : <p className="mt-1 text-sm text-muted">None stand out for your answers.</p>}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-red-600 dark:text-red-400">Weaknesses</h4>
                    {r.weaknesses.length ? (
                      <ul className="mt-1 space-y-0.5 text-sm">{r.weaknesses.map((s) => <li key={s}>− {s}</li>)}</ul>
                    ) : <p className="mt-1 text-sm text-muted">No major gaps against your answers.</p>}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link href={`/product/${p.slug}`} className="inline-flex min-h-10 items-center rounded-full bg-electric px-4 text-sm font-semibold text-white hover:bg-electric/90">
                    View details
                  </Link>
                  <SaveButtons product={p} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
