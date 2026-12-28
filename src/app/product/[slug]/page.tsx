import Link from "next/link";
import { loadActiveCatalogue } from "@/server/active-catalogue";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/seo";
import { getProducts, buildRetailerListings, getBrandName, getCategory, getProductBySlug, getRetailer, getSimilarProducts } from "@/lib/data";
import { formatDate, formatINR, formatPrice, formatValue } from "@/lib/format";
import { hasVerifiedPrice } from "@/lib/public-catalogue";
import { CATEGORY_CONFIG } from "@/lib/catalog";
import { SOURCE_TYPE_LABELS } from "@/lib/source-management";
import {
  ProductVisual,
  Breadcrumbs,
  SampleNotice,
  Stars,
  EmptyState,
  ButtonLink,
} from "@/components/common";
import { ProductGallery } from "@/components/ProductGallery";
import { RatingMeter } from "@/components/RatingMeter";
import { SaveButtons, ProductCard } from "@/components/ProductCard";
import { RetailerLink } from "@/components/RetailerLink";
import { VariantSelector } from "@/components/VariantSelector";
import { ChevronRight } from "@/components/icons";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbSchema, productSchema } from "@/lib/schema";

interface Params {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return getProducts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  await loadActiveCatalogue();
  const { slug } = await params;
  const p = getProductBySlug(slug);
  if (!p) return {};

  const brand = getBrandName(p.brandId);
  const title = `${p.name} Specs, Features & Alternatives | ${brand}`;
  const priceText = p.startingPriceINR !== null && p.priceStatus === "verified" ? `, starting price ${formatPrice(p)}` : "";
  const description = `${p.name} by ${brand}: specifications, key features${priceText} and similar products on GizMatch.`;

  const ogImage = p.images.find((i) => i.src);

  return {
    title,
    description,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: pageOpenGraph({
      title: `${p.name} | GizMatch`,
      description,
      path: `/product/${p.slug}`,
      type: "article",
      image: ogImage?.src ? { url: ogImage.src, alt: `${p.name} by ${brand}` } : undefined,
    }),
  };
}

function SpecTable({
  product,
}: {
  product: Parameters<typeof ProductVisual>[0]["product"];
}) {
  const config = CATEGORY_CONFIG[product.categoryId];

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {config.specGroups.map((group) => (
        <section
          key={group.title}
          aria-labelledby={`spec-${group.title}`}
          className="rounded-2xl border border-line bg-surface p-5"
        >
          <h3 id={`spec-${group.title}`} className="text-sm font-bold">
            {group.title}
          </h3>

          <dl className="mt-3 divide-y divide-line text-sm">
            {group.fields.map((f) => {
              const v = product.specs[f.key];

              return (
                <div
                  key={f.key}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3 py-2"
                >
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="font-medium text-ink">
                    {v === null || v === undefined ? (
                      <span className="text-muted">Not in dataset</span>
                    ) : (
                      formatValue(v, f.unit)
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}

export default async function ProductPage({ params }: Params) {
  await loadActiveCatalogue();
  const { slug } = await params;
  const product = getProductBySlug(slug);

  if (!product) notFound();

  const category = getCategory(product.categoryId);
  const brand = getBrandName(product.brandId);
  const listings = buildRetailerListings(product);
  const similar = getSimilarProducts(product, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-10">
      <JsonLd data={productSchema(product)} />

      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          {
            name: getCategory(product.categoryId)?.name ?? "Products",
            path: getCategory(product.categoryId)?.path ?? "/",
          },
          { name: product.name, path: `/product/${product.slug}` },
        ])}
      />

      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: category?.name ?? "Products", href: category?.path },
          { label: product.name },
        ]}
      />

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12">
        <div>
          <ProductGallery
            images={product.images}
            productName={product.name}
          />
        </div>

        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-muted">
            {brand}
          </p>

          <h1 className="mt-1 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Stars rating={product.verifiedRating} />

            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold">
              {product.status === "current" ? "Current model" : "Discontinued"}
            </span>
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-surface p-5">
            {hasVerifiedPrice(product) ? (
              <>
                <p className="text-sm text-muted">Starting price (verified)</p>
                <p className="mt-1 text-3xl font-bold">
                  {formatPrice(product)}
                  <span className="text-base font-normal text-muted">
                    {" "}onwards
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted">
                  Last compiled {formatDate(product.dataCompiledOn)}.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted">Price</p>
                <p className="mt-1 text-2xl font-bold">Price not verified</p>
                <p className="mt-1 text-xs text-muted">
                  GizMatch shows a price only after it has been checked against a dated source.
                </p>
              </>
            )}
          </div>

          {product.variants.length > 0 && (
            <VariantSelector
              productSlug={product.slug}
              variants={product.variants.map((v) => ({ label: v.label, priceINR: v.priceINR }))}
              linksByVariant={Object.fromEntries(
                product.variants.map((v) => [
                  v.label,
                  buildRetailerListings(product, v.label).flatMap((l) => {
                    const r = getRetailer(l.retailerId);
                    return r && l.url ? [{ retailerId: String(l.retailerId), retailerName: r.name, url: l.url }] : [];
                  }),
                ])
              )}
            />
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <SaveButtons product={product} />
          </div>

          <p className="mt-6 text-sm text-muted">{product.overview}</p>
        </div>
      </div>

      <div className="mt-12 grid gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="features"
          className="rounded-2xl border border-line bg-surface p-5"
        >
          <h2 className="text-base font-bold">Key features</h2>

          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
            {product.keyFeatures.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="pros"
          className="rounded-2xl border border-line bg-surface p-5"
        >
          <h2 className="text-base font-bold text-success">Pros</h2>

          <ul className="mt-3 space-y-1.5 text-sm">
            {product.pros.map((f) => (
              <li key={f}>+ {f}</li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="cons"
          className="rounded-2xl border border-line bg-surface p-5"
        >
          <h2 className="text-base font-bold text-red-600 dark:text-red-400">
            Cons
          </h2>

          <ul className="mt-3 space-y-1.5 text-sm">
            {product.cons.map((f) => (
              <li key={f}>− {f}</li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="specs" className="mt-12">
        <h2 className="text-xl font-bold">Full specifications</h2>

        <p className="mt-1 text-sm text-muted">
          Values not listed in our dataset are shown as “Not in dataset” rather
          than estimated.
        </p>

        <div className="mt-5">
          <SpecTable product={product} />
        </div>

        <p className="mt-4 text-xs text-muted">
          Source:{" "}
          {product.source.url ? (
            <a
              href={product.source.url}
              className="underline"
              rel="noopener noreferrer"
            >
              {product.source.name}
            </a>
          ) : (
            product.source.name
          )}
          . Compiled {formatDate(product.dataCompiledOn)}.
        </p>
      </section>

      {/* Ratings and product quality */}
      <RatingMeter
        retailerRatings={product.retailerRatings}
        qualityRatings={product.qualityRatings}
      />

      {product.sources.length > 0 && (
        <section aria-labelledby="sources" className="mt-12">
          <h2 id="sources" className="text-xl font-bold">Sources</h2>
          <p className="mt-2 text-sm text-muted">
            Where the details on this page come from. Each source states what it supports.
          </p>
          <ul className="mt-4 space-y-3">
            {product.sources.map((source) => (
              <li key={`${source.url}-${source.covers}`} className="rounded-lg border border-border p-4 text-sm">
                <p className="font-semibold">
                  <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {source.title}
                  </a>
                </p>
                <p className="mt-1 text-muted">
                  {source.sourceType ? SOURCE_TYPE_LABELS[source.sourceType] : "Source type not recorded"}
                  {" · "}Supports: {source.covers}
                  {" · "}Checked {formatDate(source.checkedOn)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="retailers" className="mt-12">
        <h2 className="text-xl font-bold">Where to buy</h2>

        <p className="mt-1 text-sm text-muted">
          Open the matching product listing or search for this model on each retailer.
          Verified product links are used wherever available.
        </p>

        {listings.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No retailer listings in this dataset yet." />
          </div>
        ) : (
          <ul className="mt-5 divide-y divide-line rounded-2xl border border-line">
            {listings.map((l) => {
              const r = getRetailer(l.retailerId);

              return (
                <li
                  key={l.retailerId}
                  className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"
                >
                  <div className="grid gap-1 text-sm">
                    <p className="font-semibold">{r?.name}</p>

                    <p className="text-muted">
                      Price: <span className="text-ink">Not captured</span> ·
                      Availability: <span className="text-ink">Not checked</span>{" "}
                      · Delivery: <span className="text-ink">Not captured</span>
                    </p>

                    <p className="text-xs text-muted">
                      Last updated {formatDate(l.lastUpdated)} · Offer: none
                      verified
                    </p>
                  </div>

                  {r && (
                    <RetailerLink
                      href={l.url ?? r.homepage}
                      productSlug={product.slug}
                      retailerSlug={String(l.retailerId)}
                      className="inline-flex min-h-10 items-center justify-center rounded-full border border-line px-4 text-sm font-semibold hover:border-electric hover:text-accent"
                    >
                      Find model on {r.name}
                    </RetailerLink>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="similar" className="mt-12">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 className="text-xl font-bold">Similar products</h2>

          {category && (
            <Link
              href={category.path}
              className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
            >
              All {category.name.toLowerCase()}
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </div>

        {similar.length === 0 ? (
          <EmptyState title="No similar products yet." />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {similar.map((s) => (
              <li key={s.id}>
                <ProductCard product={s} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-12 flex flex-wrap gap-3">
        {category && (
          <ButtonLink href={`/find/${category.id}`}>
            Find your perfect match
          </ButtonLink>
        )}

        <ButtonLink href="/compare" variant="outline">
          Compare products
        </ButtonLink>
      </div>

      <div className="mt-10">
        <SampleNotice />
      </div>
    </div>
  );
}