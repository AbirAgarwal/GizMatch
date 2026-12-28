import Link from "next/link";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { getCategories, getBrandsForCategory, getCategory, getProductsByCategory } from "@/lib/data";
import { ProductBrowser } from "@/components/ProductBrowser";
import { Breadcrumbs, ButtonLink, SampleNotice } from "@/components/common";
import { CategoryIcon } from "@/components/icons";
import type { CategoryId } from "@/types";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbSchema, categorySchema, CATEGORY_SEARCH_TERMS } from "@/lib/schema";

interface Params {
  params: Promise<{ category: string }>;
}

export function generateStaticParams() {
  return getCategories().map((c) => ({ category: c.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  await loadActiveCatalogue();
  const { category } = await params;
  const c = getCategory(category);
  if (!c) return {};
  return {
    title: `Compare ${c.name} in India: Specs, Prices & Best Matches`,
    description: `Compare ${CATEGORY_SEARCH_TERMS[c.id] ?? c.name} in India side by side. Filter by budget, brand and specs, and get personalised matches on GizMatch.`,
    alternates: { canonical: c.path },
    openGraph: pageOpenGraph({
      title: `Compare ${c.name} in India | GizMatch`,
      description: c.description,
      path: c.path,
    }),
  };
}

export default async function CategoryPage({ params }: Params) {
  await loadActiveCatalogue();
  const { category } = await params;
  const c = getCategory(category);
  if (!c) notFound();
  const id = c.id as CategoryId;
  const products = getProductsByCategory(id);
  const brands = getBrandsForCategory(id);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <JsonLd data={categorySchema(c, products)} />
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: c.name, path: c.path }])} />
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: c.name }]} />

      <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-accent">
            <CategoryIcon id={id} className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{c.name}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted">{c.description}</p>
            <p className="mt-1 text-xs text-muted">Brands: {brands.map((b) => b.name).join(", ")}</p>
          </div>
        </div>
        <ButtonLink href={`/find/${id}`} className="shrink-0">
          Find your perfect match
        </ButtonLink>
      </div>

      <div className="mt-4">
        <SampleNotice />
      </div>

      <div className="mt-8">
        <ProductBrowser products={products} categoryId={id} showSearch />
      </div>

      <p className="mt-10 text-xs text-muted">
        Looking for something else? <Link href="/search" className="underline">Search all categories</Link>.
      </p>
    </div>
  );
}
