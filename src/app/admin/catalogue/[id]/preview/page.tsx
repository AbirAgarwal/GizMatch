import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/admin-guard";
import { getCatalogueProduct, getProductSpecs } from "@/server/catalogue-admin";
import { SMARTPHONE_SPEC_FIELDS } from "@/lib/smartphone-specs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Preview product" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Shows a product as a reviewer would see it once published, read from the database, so drafts can be checked
 * before they go live. Nothing here is public: the page requires an administrator and is never linked from the site.
 */
export default async function ProductPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getCatalogueProduct(admin.db, id);
  if (!detail) notFound();
  const { product, variants } = detail;
  const specs = product.categoryId === "smartphones" ? await getProductSpecs(admin.db, id) : {};
  const live = product.publicationStatus === "published";
  const activeVariants = variants.filter((v) => !v.retiredAt);
  const specRows = SMARTPHONE_SPEC_FIELDS.filter((f) => specs[f.key] !== undefined);

  return (
    <div className="grid gap-6">
      <div role="status" className={`rounded-xl border p-4 text-sm font-semibold ${live ? "border-accent" : "border-amber-500"}`}>
        {live
          ? "This product is published and visible on the public site."
          : `Preview only. This product is ${product.publicationStatus} and is not visible to the public.`}
        <Link href={`/admin/catalogue/${id}`} className="ml-3 underline">Back to editing</Link>
      </div>

      <header>
        <p className="text-sm text-muted">{product.brandName} · {product.categoryName} · {product.slug}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{product.name}</h1>
        <p className="mt-1 text-sm text-muted">Model {product.model} · Launched {product.launchedOn}{product.announcedOn ? ` · Announced ${product.announcedOn}` : ""}</p>
        <p className="mt-3">{product.overview}</p>
      </header>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 text-lg font-bold">Exact variants</h2>
        {activeVariants.length === 0 ? (
          <p className="text-sm text-muted">No active variants yet. A product needs at least one exact variant before publishing.</p>
        ) : (
          <ul className="grid gap-1 text-sm">{activeVariants.map((v) => <li key={v.id}>{v.label}{v.colour ? ` · ${v.colour}` : ""}</li>)}</ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 text-lg font-bold">Specifications</h2>
        {product.categoryId !== "smartphones" ? (
          <p className="text-sm text-muted">Specification preview is available for smartphones only at present.</p>
        ) : specRows.length === 0 ? (
          <p className="text-sm text-muted">No specifications recorded. Unrecorded fields show as unknown on the public page.</p>
        ) : (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {specRows.map((f) => (
              <div key={f.key} className="flex justify-between gap-3 border-b border-line py-1">
                <dt className="text-muted">{f.label}</dt>
                <dd className="font-semibold">{String(specs[f.key])}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-2 text-lg font-bold">Source</h2>
        <p className="text-sm">{product.sourceName}{product.sourceUrl ? ` — ${product.sourceUrl}` : ""}</p>
      </section>
    </div>
  );
}
