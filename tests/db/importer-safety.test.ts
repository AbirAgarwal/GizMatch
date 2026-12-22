import { afterEach, describe, expect, it } from "vitest";
import { loadValidatedCatalog } from "../../scripts/catalog/model";
import { loadCatalog } from "../../scripts/catalog/load";
import { diffProducts, publicScope, readCatalogRead } from "../../scripts/catalog/parity";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";

const catalog = loadValidatedCatalog();
const opened: SqlClient[] = [];

async function fresh(): Promise<SqlClient> {
  const db = await openMemoryDatabase();
  opened.push(db);
  await prepareSupabaseLikeDatabase(db);
  await migrate(db);
  return db;
}

afterEach(async () => {
  while (opened.length) await opened.pop()!.close();
});

async function count(db: SqlClient, table: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return rows[0].n;
}

describe("a failed import leaves nothing behind", () => {
  it("rolls back every write when the parity check fails", async () => {
    const db = await fresh();
    await expect(
      loadCatalog(db, catalog, { reconcile: false, verify: async () => 1 })
    ).rejects.toThrow(/nothing was written/);
    expect(await count(db, "products")).toBe(0);
    expect(await count(db, "brands")).toBe(0);
    expect(await count(db, "prices")).toBe(0);
    expect(await count(db, "product_specs")).toBe(0);
  });

  it("rolls back a load that fails part way through", async () => {
    const db = await fresh();
    const broken = {
      ...catalog,
      canonical: catalog.canonical.map((p, i) => (i === catalog.canonical.length - 1 ? { ...p, slug: catalog.canonical[0].slug } : p)),
    };
    // A duplicate slug makes the product insert fail after brands and categories were written.
    await expect(loadCatalog(db, broken, { reconcile: false })).rejects.toThrow(/products_slug_key|duplicate/);
    expect(await count(db, "brands")).toBe(0);
    expect(await count(db, "products")).toBe(0);
  });

  it("leaves a database that can be loaded cleanly afterwards", async () => {
    const db = await fresh();
    await expect(loadCatalog(db, catalog, { reconcile: false, verify: async () => 1 })).rejects.toThrow();
    const counts = await loadCatalog(db, catalog, { reconcile: false });
    expect(counts.products).toBe(catalog.canonical.length);
  });
});

describe("repeat imports", () => {
  it("refuses a plain load into a database that already has products", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await expect(loadCatalog(db, catalog, { reconcile: false })).rejects.toThrow(/Re-run with --reconcile/);
  });

  it("a reconcile of unchanged data writes the same rows and changes nothing", async () => {
    const { db, counts } = await loadedDatabase();
    opened.push(db);
    const again = await loadCatalog(db, catalog, { reconcile: true });
    expect(again).toEqual(counts);
    expect(diffProducts(publicScope(catalog.canonical), await readCatalogRead(db))).toEqual([]);
  });

  it("refuses a reconcile that would overwrite a value changed by hand", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await db.exec("update public.products set name = 'Hand-edited name' where legacy_id = 'apple-iphone-16'");
    await expect(loadCatalog(db, catalog, { reconcile: true })).rejects.toThrow(/Nothing was written[\s\S]*apple-iphone-16 \(name\)|apple-iphone-16/);
    const { rows } = await db.query<{ name: string }>("select name from public.products where legacy_id = 'apple-iphone-16'");
    expect(rows[0].name).toBe("Hand-edited name");
  });

  it("overwrites a hand edit only when changes are explicitly accepted", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await db.exec("update public.products set name = 'Hand-edited name' where legacy_id = 'apple-iphone-16'");
    await loadCatalog(db, catalog, { reconcile: true, acceptChanges: true });
    const { rows } = await db.query<{ name: string }>("select name from public.products where legacy_id = 'apple-iphone-16'");
    const jsonName = catalog.canonical.find((x) => x.id === "apple-iphone-16")!.name;
    expect(rows[0].name).toBe(jsonName);
  });

  it("refuses a reconcile that would replace price history added by hand", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const priceCount = await count(db, "prices");
    await db.exec(`insert into public.prices (product_id, amount, price_status, observed_on)
      select id, 70000, 'sample', '2026-12-01' from public.products where legacy_id = 'apple-iphone-16'`);
    await expect(loadCatalog(db, catalog, { reconcile: true })).rejects.toThrow(/prices for apple-iphone-16/);
    expect(await count(db, "prices")).toBe(priceCount + 1);
  });

  it("never republishes an archived product", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await db.exec("update public.products set publication_status = 'archived' where legacy_id = 'apple-iphone-16'");
    await expect(loadCatalog(db, catalog, { reconcile: true })).rejects.toThrow(/not published in the database: apple-iphone-16/);
    await loadCatalog(db, catalog, { reconcile: true, acceptChanges: true });
    const { rows } = await db.query<{ publication_status: string }>(
      "select publication_status from public.products where legacy_id = 'apple-iphone-16'");
    expect(rows[0].publication_status).toBe("archived");
  });

  it("keeps, and reports, a published product that is missing from the JSON", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await db.exec(`insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
      launched_on, source_name, data_compiled_on, catalogue_position, publication_status)
      values ('db-only-phone', 'db-only-phone', 'samsung', 'smartphones', 'DB only', 'DB only', 'x', 'unknown',
      '2030-01-01', 'internal', '2026-12-21', 9100, 'published')`);
    await loadCatalog(db, catalog, { reconcile: true });
    expect(await count(db, "products")).toBe(catalog.canonical.length + 1);
  });

  it("never touches approved storage images during a reconcile", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const imageCount = await count(db, "product_images");
    await db.exec(`insert into public.product_images (product_id, position, storage_bucket, storage_path, alt, review_status,
        source_url, credit, license, license_url, licence_type, attribution_text, retrieved_on,
        intended_use, commercial_use_allowed, derivatives_allowed, share_alike_required, approved_by)
      select id, 50, 'product-images', 'samsung-galaxy-s25/50-abc.webp', 'Approved', 'approved',
        'https://example.com/s', 'Credit', 'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/',
        'cc_by', 'Credit', '2026-12-01', 'display_unchanged', true, true, false, 'test reviewer'
      from public.products where legacy_id = 'samsung-galaxy-s25'`);
    await loadCatalog(db, catalog, { reconcile: true });
    expect(await count(db, "product_images")).toBe(imageCount + 1);
  });
});
