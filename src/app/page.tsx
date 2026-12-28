import Link from "next/link";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { getBrands, getCategories, getProducts, getProductsByCategory } from "@/lib/data";
import type { Product } from "@/types";
import { SearchBox } from "@/components/SearchBox";
import { CategoryIcon, ScaleIcon, ChevronRight } from "@/components/icons";
import { ProductCard } from "@/components/ProductCard";
import { SampleNotice } from "@/components/common";

export const metadata: Metadata = {
  title: {
    absolute: "GizMatch: Compare Mobile Phones, Laptops & Electronics in India | Find Your Perfect Match",
  },
  description:
    "GizMatch (Giz Match) helps you compare mobile phones, laptops, tablets, smartwatches, headphones, gaming consoles and accessories in India. Filter by budget and specs, and get a personalised match.",
  alternates: { canonical: "/" },
  verification: {
    google: "BT3YBzxJqL5VN4IobjVX60Anpn1EyeoVTV7HjCXuhEE",
  },
  openGraph: pageOpenGraph({
    title: "GizMatch: Compare Mobile Phones, Laptops & Electronics in India",
    description: "Compare mobile phones, laptops, tablets, smartwatches, headphones, gaming consoles and accessories in India.",
    path: "/",
  }),
};

function Section({ id, title, action, children }: { id: string; title: string; action?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mx-auto max-w-7xl px-4 py-10 sm:py-12">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 id={id} className="text-xl font-bold sm:text-2xl">{title}</h2>
        {action && (
          <Link href={action.href} className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
            {action.label} <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function ProductRow({ items }: { items: Product[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  );
}

export default async function HomePage() {
  await loadActiveCatalogue();
  const trending = [...getProducts()].sort((a, b) => (a.popularityRank ?? 9999) - (b.popularityRank ?? 9999)).slice(0, 4);
  const recent = [...getProducts()].sort((a, b) => b.launchedOn.localeCompare(a.launchedOn)).slice(0, 4);
  const phones = getProductsByCategory("smartphones").slice(0, 4);
  const laptops = getProductsByCategory("laptops").slice(0, 4);
  const brandCounts = getBrands().map((b) => ({ brand: b, count: getProducts().filter((p) => p.brandId === b.id).length }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <>
      {/* Search-first opener: the catalogue is the focus, not marketing copy. */}
      <section aria-label="Search GizMatch" className="border-b border-line bg-gradient-to-b from-surface to-page">
        <div className="mx-auto max-w-7xl px-4 pb-8 pt-8 sm:pt-12">
          <p className="text-sm font-semibold text-accent">Find Your Perfect Match.</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Discover, compare and choose the electronics that fit your life and budget.
          </h1>
          <div className="mt-6 max-w-2xl">
            <SearchBox id="home-search" />
            <p className="mt-2 text-xs text-muted">Try “iPhone 16”, “MacBook Air”, “HP Pavilion” or “Sony headphones”.</p>
          </div>

          <nav aria-label="Product categories" className="mt-8">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {getCategories().map((c) => (
                <li key={c.id}>
                  <Link
                    href={c.path}
                    className="flex h-full flex-col items-start gap-3 rounded-2xl border border-line bg-page p-4 transition-colors hover:border-electric"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-accent">
                      <CategoryIcon id={c.id} className="h-5 w-5" />
                    </span>
                    <span className="text-sm font-semibold leading-tight">{c.shortName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      {/* Signature feature */}
      <Section id="find-match" title="Find Your Perfect Match">
        <div className="grid gap-5 rounded-3xl bg-navy p-6 text-white sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="text-sm font-semibold text-success">Guided recommendations</p>
            <h3 className="mt-2 text-2xl font-bold">Answer a few questions. Get the three best matches.</h3>
            <p className="mt-2 max-w-2xl text-sm text-slate">
              Our advisor asks only the questions that matter for your category, then scores every product in the catalogue against your answers, with the reasons spelled out.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {getCategories().slice(0, 4).map((c) => (
              <Link
                key={c.id}
                href={`/find/${c.id}`}
                className="inline-flex min-h-11 items-center rounded-full bg-electric px-4 text-sm font-semibold text-white hover:bg-electric/90"
              >
                {c.shortName}
              </Link>
            ))}
            <Link href="/find" className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-4 text-sm font-semibold hover:bg-white/10">
              All categories
            </Link>
          </div>
        </div>
      </Section>

      <Section id="trending" title="Trending products" action={{ href: "/smartphones", label: "Browse all" }}>
        <ProductRow items={trending} />
      </Section>

      <Section id="popular-phones" title="Popular smartphones" action={{ href: "/smartphones", label: "All phones" }}>
        <ProductRow items={phones} />
      </Section>

      <Section id="popular-laptops" title="Popular laptops" action={{ href: "/laptops", label: "All laptops" }}>
        <ProductRow items={laptops} />
      </Section>

      <Section id="brands" title="Popular brands">
        <ul className="flex flex-wrap gap-2">
          {brandCounts.map(({ brand, count }) => (
            <li key={brand.id}>
              <Link
                href={`/search?q=${encodeURIComponent(brand.name)}`}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-electric hover:text-accent"
              >
                {brand.name}
                <span className="text-xs font-normal text-muted">{count}</span>
                {brand.origin === "Indian" && <span className="rounded bg-mint/15 px-1.5 text-[10px] font-semibold text-success">Indian</span>}
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="recent" title="Recently added" action={{ href: "/audio", label: "Explore" }}>
        <ProductRow items={recent} />
      </Section>

      <Section id="compare-intro" title="Compare before you choose">
        <div className="grid gap-6 rounded-3xl border border-line bg-surface p-6 sm:p-8 lg:grid-cols-[auto_1fr] lg:items-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet/15 text-accent2">
            <ScaleIcon className="h-7 w-7" />
          </span>
          <div>
            <h3 className="text-xl font-bold">Put two or three products side by side</h3>
            <p className="mt-2 max-w-3xl text-sm text-muted">
              Compare specifications, verified prices where they exist, and pros and cons across any category. Differences are highlighted automatically, and your selection is saved in this browser.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/smartphones" className="inline-flex min-h-11 items-center rounded-full bg-electric px-5 text-sm font-semibold text-white hover:bg-electric/90">
                Pick products to compare
              </Link>
              <Link href="/compare" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-semibold hover:border-electric">
                Open comparison
              </Link>
            </div>
          </div>
        </div>
      </Section>

      <div className="mx-auto max-w-7xl px-4 pb-6">
        <SampleNotice />
        <p className="mt-2 text-xs text-muted">{getProducts().length} products across {getCategories().length} categories in this catalogue version.</p>
      </div>
    </>
  );
}
