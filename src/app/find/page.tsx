import Link from "next/link";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { getCategories } from "@/lib/data";
import { CategoryIcon } from "@/components/icons";
import { Breadcrumbs } from "@/components/common";

export const metadata: Metadata = {
  title: "Find your perfect match",
  description: "Pick a category and answer a few questions to get personalised electronics recommendations on GizMatch.",
  alternates: { canonical: "/find" },
  openGraph: pageOpenGraph({
    title: "Find your perfect match",
    description: "Pick a category and answer a few questions to get personalised electronics recommendations on GizMatch.",
    path: "/find",
  }),
};

export default async function FindIndexPage() {
  await loadActiveCatalogue();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Find your perfect match" }]} />
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Find your perfect match</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">Choose what you are shopping for. The advisor asks only relevant questions and explains every recommendation.</p>
      <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {getCategories().map((c) => (
          <li key={c.id}>
            <Link href={`/find/${c.id}`} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-electric">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface-2 text-accent">
                <CategoryIcon id={c.id} className="h-6 w-6" />
              </span>
              <span>
                <span className="block font-semibold">{c.name}</span>
                <span className="block text-sm text-muted">Start the advisor</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
