import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/common";

/** Shared layout for the legal and product-information pages. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: title }]} />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 text-sm text-muted">Last updated {updated}.</p>
      <div className="mt-8 grid gap-8 text-base leading-relaxed text-ink">{children}</div>
      <p className="mt-10 rounded-xl border border-line bg-surface-2 p-4 text-sm text-muted">
        This page has not yet been reviewed by a qualified lawyer. It describes how GizMatch operates today and will be updated when that changes.
      </p>
    </div>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-xl font-bold">{title}</h2>
      <div className="mt-3 grid gap-3 text-muted">{children}</div>
    </section>
  );
}
