import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { listCatalogueProducts } from "@/server/catalogue-admin";
import { NewProductForm, RetailerForm } from "@/components/admin/CatalogueForms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Catalogue" };

export default async function AdminCataloguePage() {
  const admin = await requireAdmin();
  const [products, brands, categories, retailers] = await Promise.all([
    listCatalogueProducts(admin.db),
    admin.db.query<{ id: string; name: string }>("select id, name from public.brands order by name"),
    admin.db.query<{ id: string; name: string }>("select id, name from public.categories order by name"),
    admin.db.query<{ id: string; name: string }>("select id, name from public.retailers order by name"),
  ]);

  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">Catalogue</h1>
        <p className="mt-1 text-sm text-muted">
          {products.length} products. Changes are saved to the database immediately. Products are archived, never deleted.
        </p>
      </header>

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
