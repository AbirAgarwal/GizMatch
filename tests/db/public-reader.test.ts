import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";
import { loadPublicCatalogue } from "@/server/public-catalogue";
import type { CatalogSnapshot } from "@/lib/catalog-snapshot";

/**
 * The public reader role (gizmatch_reader) and the runtime catalogue loader.
 *
 * Every read here runs under SET ROLE gizmatch_reader, the same way production does. Each test checks what the
 * public may see, and what it must not see. The first test also checks that all existing products are present.
 */

const opened: SqlClient[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

async function fresh(): Promise<SqlClient> {
  const { db } = await loadedDatabase();
  opened.push(db);
  return db;
}

/** Runs a function as the public reader role, then returns to the owner. */
async function asReader<T>(db: SqlClient, fn: (q: SqlClient) => Promise<T>): Promise<T> {
  await db.exec("set role gizmatch_reader");
  try {
    return await fn(db);
  } finally {
    await db.exec("reset role");
  }
}

/** Expects a statement to be refused for the reader role. Returns the refusal message. */
async function readerDenied(db: SqlClient, sql: string, params?: unknown[]): Promise<string> {
  await db.exec("set role gizmatch_reader");
  try {
    await db.query(sql, params);
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.exec("reset role");
  }
  throw new Error(`Expected the public reader to be refused: ${sql}`);
}

function snapshotProducts(): CatalogSnapshot["products"] {
  const file = path.join(process.cwd(), "src", "generated", "catalog.snapshot.json");
  return (JSON.parse(readFileSync(file, "utf8")) as CatalogSnapshot).products;
}

describe("the public reader sees the existing catalogue", () => {
  it("loads every existing product, with the same identifiers and shape as the build snapshot", async () => {
    const db = await fresh();
    const loaded = await asReader(db, (q) =>
      loadPublicCatalogue(async (fn) => fn(q))
    );
    const expected = snapshotProducts();
    expect(loaded.products.length).toBe(expected.length);
    expect(loaded.products.length).toBeGreaterThanOrEqual(31);
    expect(new Set(loaded.products.map((p) => p.id))).toEqual(new Set(expected.map((p) => p.id)));
  });

  it("matches the snapshot on the fields the website depends on, for every product", async () => {
    const db = await fresh();
    const loaded = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const byId = new Map(loaded.products.map((p) => [p.id, p]));
    for (const expected of snapshotProducts()) {
      const actual = byId.get(expected.id);
      expect(actual, `missing product ${expected.id}`).toBeDefined();
      expect(actual!.slug).toBe(expected.slug);
      expect(actual!.name).toBe(expected.name);
      expect(actual!.brandId).toBe(expected.brandId);
      expect(actual!.categoryId).toBe(expected.categoryId);
      expect(actual!.launchedOn).toBe(expected.launchedOn);
      expect(actual!.priceStatus).toBe(expected.priceStatus);
      expect(actual!.startingPriceINR).toBe(expected.startingPriceINR);
      expect(actual!.variants.map((v) => [v.label, v.priceINR])).toEqual(expected.variants.map((v) => [v.label, v.priceINR]));
      expect(actual!.retailerIds).toEqual(expected.retailerIds);
      expect(Object.keys(actual!.specs).sort()).toEqual(Object.keys(expected.specs).sort());
    }
  });

  it("returns categories, brands and retailers that match the snapshot", async () => {
    const db = await fresh();
    const loaded = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const file = path.join(process.cwd(), "src", "generated", "catalog.snapshot.json");
    const snap = JSON.parse(readFileSync(file, "utf8")) as CatalogSnapshot;
    expect(loaded.categories.map((c) => c.id).sort()).toEqual(snap.categories.map((c) => c.id).sort());
    expect(loaded.brands.map((b) => b.id).sort()).toEqual(snap.brands.map((b) => b.id).sort());
    expect(loaded.retailers.map((r) => r.id).sort()).toEqual(snap.retailers.map((r) => r.id).sort());
  });
});

describe("the public reader cannot reach private or internal data", () => {
  it("is refused every administrator, feedback and analytics table", async () => {
    const db = await fresh();
    for (const table of ["admin_sessions", "admin_audit_log", "admin_totp_steps", "feedback_submissions", "analytics_events", "rate_limits", "verification_events"]) {
      expect(await readerDenied(db, `select * from public.${table}`)).toMatch(/permission denied/i);
    }
  });

  it("is refused writes to the catalogue", async () => {
    const db = await fresh();
    expect(await readerDenied(db, "update public.products set name = 'x'")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "insert into public.prices (product_id, price_status, amount, observed_on) values (null, 'verified', 1, '2026-01-01')")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "delete from public.product_variants")).toMatch(/permission denied/i);
  });

  it("cannot read internal variant, image, rating or listing columns", async () => {
    const db = await fresh();
    expect(await readerDenied(db, "select verification_status from public.product_variants")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "select retired_at from public.product_variants")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "select approved_by from public.product_images")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "select score from public.product_retailer_ratings")).toMatch(/permission denied/i);
    expect(await readerDenied(db, "select product_url from public.variant_listings")).toMatch(/permission denied/i);
  });
});

describe("the public view applies publication and verification rules", () => {
  it("hides a product once it is no longer published", async () => {
    const db = await fresh();
    const before = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const target = before.products[0];
    await db.exec(`update public.products set publication_status = 'draft' where legacy_id = '${target.id.replace(/'/g, "")}'`);
    const after = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    expect(after.products.find((p) => p.id === target.id)).toBeUndefined();
    expect(after.products.length).toBe(before.products.length - 1);
  });

  it("does not show an estimated or sample price as a price", async () => {
    const db = await fresh();
    const product = (await db.query<{ id: string; legacy_id: string }>(
      "select p.id, p.legacy_id from public.products p where not exists (select 1 from public.prices pr where pr.product_id = p.id and pr.price_status = 'verified' and pr.variant_id is null and pr.retailer_id is null) limit 1"
    )).rows[0];
    expect(product).toBeDefined();
    await db.exec(`insert into public.sources (url, title) values ('https://example.com/estimate-source', 'Estimate source') on conflict (url) do nothing`);
    await db.exec(
      `insert into public.prices (product_id, price_status, amount, observed_on, source_id) values ('${product.id}', 'estimated', 12345, '2026-01-01', (select id from public.sources where url = 'https://example.com/estimate-source'))`
    );
    const loaded = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const shown = loaded.products.find((p) => p.id === product.legacy_id)!;
    expect(shown.startingPriceINR).toBeNull();
    expect(shown.priceStatus).toBe("unavailable");
  });

  it("hides a retired variant from the public", async () => {
    const db = await fresh();
    const loaded = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const withVariants = loaded.products.find((p) => p.variants.length > 1)!;
    const variantRow = (await db.query<{ id: string }>(
      "select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = $1 order by v.position limit 1",
      [withVariants.id]
    )).rows[0];
    await db.query("update public.product_variants set retired_at = now() where id = $1", [variantRow.id]);
    const after = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    const afterProduct = after.products.find((p) => p.id === withVariants.id)!;
    expect(afterProduct.variants.length).toBe(withVariants.variants.length - 1);
  });

  it("shows an approved image with its licence, and hides it once it is no longer approved", async () => {
    const db = await fresh();
    const product = (await db.query<{ id: string; legacy_id: string }>("select id, legacy_id from public.products order by catalogue_position limit 1")).rows[0];
    // A complete approved row: storage path, credit, licence, licence link and source link are all required by the schema.
    await db.exec(`insert into public.product_images (product_id, position, storage_bucket, storage_path, alt, source_url, credit, license, license_url, review_status, licence_type, attribution_text, retrieved_on, intended_use, commercial_use_allowed, derivatives_allowed, share_alike_required, approved_by)
      values ('${product.id}', 99, 'product-images', 'test/approved.jpg', 'Test image', 'https://example.com/source', 'Test credit', 'cc_by', 'https://creativecommons.org/licenses/by/4.0/', 'approved', 'cc_by', 'Test credit, CC BY 4.0', '2026-12-01', 'display_unchanged', true, true, false, 'test-curator')`);
    const shown = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q), "https://project.example.co"));
    const image = shown.products.find((p) => p.id === product.legacy_id)!.images.find((i) => i.storagePath === "test/approved.jpg");
    expect(image).toBeDefined();
    expect(image!.src).toBe("https://project.example.co/storage/v1/object/public/product-images/test/approved.jpg");
    expect(image!.license).toBe("cc_by");
    expect(image!.credit).toBe("Test credit");

    await db.exec("update public.product_images set review_status = 'rejected', storage_bucket = 'product-images-pending' where storage_path = 'test/approved.jpg'");
    const after = await asReader(db, (q) => loadPublicCatalogue(async (fn) => fn(q)));
    expect(after.products.find((p) => p.id === product.legacy_id)!.images.find((i) => i.storagePath === "test/approved.jpg")).toBeUndefined();
  });

  it("refuses to publish a catalogue that fails the safety checks", async () => {
    await expect(
      loadPublicCatalogue(async () => ({ products: [], brands: [], categories: [], retailers: [] }) as never)
    ).rejects.toThrow();
  });
});
