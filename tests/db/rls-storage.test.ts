import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { asRole, expectDenied, loadedDatabase } from "./harness";

let db: SqlClient;
const PUBLISHED_COUNT = 34;

beforeAll(async () => {
  ({ db } = await loadedDatabase());
  // A draft product, created by the service role, to prove unpublished data stays hidden.
  await db.exec(`
    insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
      launched_on, source_name, data_compiled_on, catalogue_position, publication_status)
    values ('draft-test-phone', 'draft-test-phone', 'samsung', 'smartphones', 'Draft Test', 'Draft Test',
      'Not for publication', 'unknown', '2030-01-01', 'internal', '2026-12-21', 9000, 'draft');
  `);
}, 120000);

afterAll(async () => {
  await db?.close();
});

describe("row-level security for anon", () => {
  it("can read every published product", async () => {
    const rows = await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from public.products where publication_status = 'published'");
    expect(rows[0].n).toBe(PUBLISHED_COUNT);
  });

  it("cannot see draft products", async () => {
    const rows = await asRole<{ legacy_id: string }>(db, "anon", "select legacy_id from public.products where legacy_id = 'draft-test-phone'");
    expect(rows).toHaveLength(0);
  });

  it("reads the catalogue read model for published products only", async () => {
    const rows = await asRole<{ product: { id: string } }>(db, "anon", "select product from public.catalog_products");
    expect(rows).toHaveLength(PUBLISHED_COUNT);
    expect(rows.map((r) => r.product.id)).not.toContain("draft-test-phone");
  });

  it("cannot see child rows of a draft product", async () => {
    await db.exec(`
      insert into public.prices (product_id, amount, price_status, observed_on, source_id)
      select id, 99999, 'sample', '2026-12-21', null from public.products where legacy_id = 'draft-test-phone';
    `);
    const rows = await asRole<{ n: number }>(db, "anon",
      `select count(*)::int as n from public.prices pr join public.products p on p.id = pr.product_id
       where p.legacy_id = 'draft-test-phone'`);
    expect(rows[0].n).toBe(0);
  });

  it("cannot insert a product", async () => {
    const message = await expectDenied(db, "anon",
      `insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
         launched_on, source_name, data_compiled_on, catalogue_position)
       values ('anon-attempt', 'anon-attempt', 'apple', 'smartphones', 'x', 'x', 'x', 'unknown',
         '2024-01-01', 'x', '2024-01-01', 9001)`);
    expect(message).toMatch(/permission denied|row-level security/);
  });

  it("cannot update a product", async () => {
    const message = await expectDenied(db, "anon", "update public.products set name = 'hacked' where legacy_id = 'apple-iphone-16'");
    expect(message).toMatch(/permission denied|row-level security/);
  });

  it("cannot delete a product", async () => {
    const message = await expectDenied(db, "anon", "delete from public.products where legacy_id = 'apple-iphone-16'");
    expect(message).toMatch(/permission denied|row-level security/);
  });

  it("cannot change a price", async () => {
    const message = await expectDenied(db, "anon", "update public.prices set amount = 1 where amount is not null");
    expect(message).toMatch(/permission denied|row-level security/);
  });

  it("cannot write specifications", async () => {
    const message = await expectDenied(db, "anon",
      "insert into public.product_specs (product_id, category_id, spec_key, value_number) select id, 'smartphones', 'ram_gb', 1 from public.products limit 1");
    expect(message).toMatch(/permission denied|row-level security/);
  });

  it("cannot call the spec validation function directly", async () => {
    const message = await expectDenied(db, "anon", "select public.validate_product_spec()");
    expect(message).toMatch(/permission denied|function/);
  });

  it("cannot see a pending image", async () => {
    await db.exec(`
      insert into public.product_images (product_id, position, storage_bucket, storage_path, alt, review_status)
      select id, 9, 'product-images', 'pending/test.webp', 'pending', 'pending' from public.products where legacy_id = 'apple-iphone-16';
    `);
    const rows = await asRole<{ n: number }>(db, "anon",
      "select count(*)::int as n from public.product_images where review_status = 'pending'");
    expect(rows[0].n).toBe(0);
  });
});

describe("the service role used by the importer", () => {
  it("can write products, including drafts", async () => {
    await db.exec("set role service_role");
    try {
      await db.query(
        `insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
           launched_on, source_name, data_compiled_on, catalogue_position, publication_status)
         values ('service-draft', 'service-draft', 'samsung', 'smartphones', 'Service Draft', 'Service Draft',
           'x', 'unknown', '2030-01-01', 'internal', '2026-12-21', 9002, 'draft')`
      );
    } finally {
      await db.exec("reset role");
    }
    const rows = await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from public.products where legacy_id = 'service-draft'");
    expect(rows[0].n).toBe(0);
  });
});

describe("product image storage", () => {
  it("publishes the product-images bucket with a size limit and image types only", async () => {
    const { rows } = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'product-images'"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].public).toBe(true);
    expect(rows[0].file_size_limit).toBe(2097152);
    expect(rows[0].allowed_mime_types).toEqual(["image/webp", "image/jpeg", "image/png"]);
  });

  it("lets anon read objects in product-images", async () => {
    await db.exec(`insert into storage.objects (bucket_id, name) values ('product-images', 'smartphones/test.webp')`);
    const rows = await asRole<{ name: string }>(db, "anon", "select name from storage.objects where bucket_id = 'product-images'");
    expect(rows.map((r) => r.name)).toContain("smartphones/test.webp");
  });

  it("refuses an anon upload", async () => {
    const message = await expectDenied(db, "anon",
      "insert into storage.objects (bucket_id, name) values ('product-images', 'smartphones/hostile.webp')");
    expect(message).toMatch(/row-level security|permission denied/);
  });

  it("refuses an anon delete of a stored image", async () => {
    await db.exec("set role anon");
    try {
      const { rows } = await db.query("delete from storage.objects where bucket_id = 'product-images' returning name");
      expect(rows).toHaveLength(0);
    } finally {
      await db.exec("reset role");
    }
    const rows = await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from storage.objects where name = 'smartphones/test.webp'");
    expect(rows[0].n).toBe(1);
  });
});
