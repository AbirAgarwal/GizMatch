import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { listCatalogueProducts } from "@/server/catalogue-admin";
import { NewProductForm, RetailerForm } from "@/components/admin/CatalogueForms";
import { filterAndSortProducts, parseProductListQuery, SORT_KEYS } from "@/lib/admin-product-filter";

const PUBLICATION_OPTIONS = ["draft", "published", "archived"] as const;

export const dynamic = "force-dynamic";
export const metadata = { title: "Catalogue" };

export default async function AdminCataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const query = parseProductListQuery(await searchParams);
  const [allProducts, brands, categories, retailers] = await Promise.all([
    listCatalogueProducts(admin.db),
    admin.db.query<{ id: string; name: string }>("select id, name from public.brands order by name"),
    admin.db.query<{ id: string; name: string }>("select id, name from public.categories order by name"),
    admin.db.query<{ id: string; name: string }>("select id, name from public.retailers order by name"),
  ]);

  const products = filterAndSortProducts(allProducts, query);
  const brandNames = [...new Set(allProducts.map((p) => p.brandName))].sort();

  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">Catalogue</h1>
        <p className="mt-1 text-sm text-muted">
          {products.length} of {allProducts.length} products shown. Changes are saved to the database immediately. Products are archived, never deleted.
        </p>
      </header>

      <form method="get" className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-4" aria-label="Filter products">
        <label className="grid gap-1 text-sm font-semibold">Search
          <input name="q" defaultValue={query.q} placeholder="Name, model or slug" className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal" />
        </label>
        <label className="grid gap-1 text-sm font-semibold">Brand
          <select name="brand" defaultValue={query.brand} className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal">
            <option value="">All brands</option>
            {brandNames.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Publication
          <select name="publication" defaultValue={query.publication} className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal">
            <option value="">Any status</option>
            {PUBLICATION_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Sort by
          <select name="sort" defaultValue={query.sort} className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal">
            {SORT_KEYS.map((s) => <option key={s} value={s}>{s === "launched" ? "launch date (newest)" : s}</option>)}
          </select>
        </label>
        <div className="sm:col-span-4 flex gap-3">
          <button type="submit" className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white">Apply</button>
          <Link href="/admin/catalogue" className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Clear</Link>
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Product</th>
              <th className="px-3 py-2">Brand</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Publication</th>
              <th className="px-3 py-2">Variants</th>
              <th className="px-3 py-2">Links</th>
              <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="px-3 py-2 font-semibold">{p.name}<div className="text-xs font-normal text-muted">{p.slug}</div></td>
                <td className="px-3 py-2">{p.brandName}</td>
                <td className="px-3 py-2">{p.categoryName}</td>
                <td className="px-3 py-2">{p.publicationStatus}</td>
                <td className="px-3 py-2">{p.variantCount}</td>
                <td className="px-3 py-2">{p.listingCount}</td>
                <td className="px-3 py-2 text-right"><Link href={`/admin/catalogue/${p.id}`} className="font-semibold text-accent hover:underline">Edit</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 text-lg font-bold">Add a product</h2>
        <p className="mb-4 text-sm text-muted">A product needs a named source with a link. Add exact variants after saving.</p>
        <NewProductForm brands={brands.rows} categories={categories.rows} />
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="mb-3 text-lg font-bold">Retailers</h2>
        <p className="mb-4 text-sm text-muted">{retailers.rows.length} retailers. Homepages must use https.</p>
        <RetailerForm />
      </section>
    </div>
  );
}
