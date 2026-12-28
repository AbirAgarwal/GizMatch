import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/admin-guard";
import { getCatalogueProduct, getProductSpecs } from "@/server/catalogue-admin";
import { ListingForm, ListingRow, PriceForm, ProductEditForm, VariantForm } from "@/components/admin/CatalogueForms";
import { SmartphoneSpecForm } from "@/components/admin/SpecForm";
import { ArchiveProductControl, DuplicateProductForm } from "@/components/admin/ProductLifecycle";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit product" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminProductPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getCatalogueProduct(admin.db, id);
  if (!detail) notFound();
  const { product, variants, retailers } = detail;
  const specs = product.categoryId === "smartphones" ? await getProductSpecs(admin.db, product.id) : null;

  return (
    <div className="grid gap-8">
      <header>
        <p className="text-sm text-muted">{product.brandName} · {product.categoryName} · {product.slug}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{product.name}</h1>
        <p className="mt-2"><Link href={`/admin/catalogue/${product.id}/preview`} className="text-sm font-semibold text-accent underline">Preview as published</Link></p>
        <p className="mt-1 text-sm text-muted">Source: {product.sourceName}{product.sourceUrl ? ` (${product.sourceUrl})` : ""}</p>
      </header>

      <Section title="Product details">
        <ProductEditForm productId={product.id} product={product} />
      </Section>

      <Section title="Template and archive">
        <div className="grid gap-6">
          <DuplicateProductForm productId={product.id} productName={product.name} />
          {product.publicationStatus !== "archived" && (
            <ArchiveProductControl
              productId={product.id}
              productName={product.name}
              product={{ name: product.name, model: product.model, overview: product.overview, status: product.status, launchedOn: product.launchedOn, announcedOn: product.announcedOn, releaseRegion: product.releaseRegion }}
            />
          )}
        </div>
      </Section>

      {specs && (
        <Section title="Specifications (smartphone)">
          <SmartphoneSpecForm productId={product.id} values={specs} />
        </Section>
      )}

      <Section title={`Exact variants (${variants.filter((v) => !v.retiredAt).length} active)`}>
        <div className="grid gap-6">
          {variants.map((v) => (
            <div key={v.id} className="grid gap-4 rounded-xl border border-line p-4">
              <h3 className="font-bold">{v.label} <span className="text-xs font-normal text-muted">· {v.statusText}</span></h3>
              <VariantForm productId={product.id} variant={v} />

              <div className="grid gap-3">
                <h4 className="text-sm font-semibold">Retailer links for this variant only</h4>
                {v.listings.length === 0 && <p className="text-sm text-muted">No links yet.</p>}
                {v.listings.map((l) => <ListingRow key={l.id} productId={product.id} listing={l} />)}
                {!v.retiredAt && <ListingForm productId={product.id} variantId={v.id} retailers={retailers} />}
              </div>

              <div className="grid gap-3">
                <h4 className="text-sm font-semibold">Verified prices</h4>
                {v.prices.length === 0 && <p className="text-sm text-muted">No verified prices. Prices are shown only with a source and date.</p>}
                <ul className="grid gap-1 text-sm">
                  {v.prices.map((p) => (
                    <li key={p.id}>₹{Number(p.amount).toLocaleString("en-IN")} on {p.observedOn} · <a className="underline" href={p.sourceUrl} rel="noopener noreferrer">{p.sourceTitle}</a></li>
                  ))}
                </ul>
                {!v.retiredAt && <PriceForm productId={product.id} variantId={v.id} retailers={retailers} />}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Add an exact variant">
        <VariantForm productId={product.id} />
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
