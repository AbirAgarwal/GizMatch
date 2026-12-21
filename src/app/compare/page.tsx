import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { Breadcrumbs } from "@/components/common";
import { CompareView } from "@/components/CompareView";

export const metadata: Metadata = {
  title: "Compare products",
  description: "Compare up to three electronics side by side: specifications, reference prices, pros, cons and differences.",
  alternates: { canonical: "/compare" },
  openGraph: pageOpenGraph({
    title: "Compare products",
    description: "Compare up to three electronics side by side: specifications, reference prices, pros, cons and differences.",
    path: "/compare",
  }),
  robots: { index: false, follow: true },
};

export default function ComparePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Compare" }]} />
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Compare products</h1>
      <p className="mt-1 text-sm text-muted">Comparison selections are saved in this browser only.</p>
      <div className="mt-8">
        <CompareView />
      </div>
    </div>
  );
}
