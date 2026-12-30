import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { asRole, expectDenied, loadedDatabase } from "./harness";

let db: SqlClient;
const PUBLISHED_COUNT = 128;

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

  it("lets anon read the source of a published product", async () => {
    const rows = await asRole<{ url: string }>(db, "anon",
      "select s.url from public.sources s join public.product_sources ps on ps.source_id = s.id join public.products p on p.id = ps.product_id where p.legacy_id = 'samsung-galaxy-s24'");
    expect(rows.map((r) => r.url)).toContain("https://en.wikipedia.org/wiki/Samsung_Galaxy_S24");
  });

  it("shows the source inside the public read model", async () => {
    const rows = await asRole<{ product: { id: string; sources: { url: string }[] } }>(db, "anon",
      "select product from public.catalog_products");
    const phone = rows.find((r) => r.product.id === "samsung-galaxy-s24");
    expect(phone?.product.sources.map((s) => s.url)).toContain("https://en.wikipedia.org/wiki/Samsung_Galaxy_S24");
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
      select id, 9, 'product-images-pending', 'pending/test.webp', 'pending', 'pending' from public.products where legacy_id = 'apple-iphone-16';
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
  it("has a public bucket for approved images and a private bucket for everything else", async () => {
    const { rows } = await db.query<{ id: string; public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      "select id, public, file_size_limit, allowed_mime_types from storage.buckets where id like 'product-images%' order by id"
    );
    expect(rows.map((r) => [r.id, r.public])).toEqual([
      ["product-images", true],
      ["product-images-pending", false],
    ]);
    for (const r of rows) {
      expect(r.file_size_limit).toBe(2097152);
      expect(r.allowed_mime_types).toEqual(["image/webp", "image/jpeg", "image/png"]);
    }
  });

  it("grants anonymous and authenticated users no storage policy at all", async () => {
    const { rows } = await db.query<{ policyname: string }>(
      `select policyname from pg_policies
       where schemaname = 'storage' and tablename = 'objects'
         and (roles && array['anon'::name, 'authenticated'::name] or roles = array['public'::name])`
    );
    expect(rows).toEqual([]);
  });

  it("stops anonymous users listing objects in either bucket", async () => {
    await db.exec(`
      insert into storage.objects (bucket_id, name) values ('product-images', 'approved/a.webp');
      insert into storage.objects (bucket_id, name) values ('product-images-pending', 'pending/b.webp');
    `);
    const rows = await asRole<{ name: string }>(db, "anon", "select name from storage.objects where bucket_id like 'product-images%'");
    expect(rows).toHaveLength(0);
  });

  it("refuses an anonymous upload", async () => {
    const message = await expectDenied(db, "anon",
      "insert into storage.objects (bucket_id, name) values ('product-images', 'approved/hostile.webp')");
    expect(message).toMatch(/row-level security|permission denied/);
  });

  it("refuses an anonymous delete, which removes nothing", async () => {
    await db.exec("set role anon");
    try {
      const { rows } = await db.query("delete from storage.objects where bucket_id like 'product-images%' returning name");
      expect(rows).toHaveLength(0);
    } finally {
      await db.exec("reset role");
    }
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from storage.objects where bucket_id like 'product-images%'");
    expect(rows[0].n).toBe(2);
  });
});

describe("image review status and bucket agree", () => {
  const insertImage = (status: string, bucket: string | null, path: string | null, publicPath: string | null = null) =>
    db.query(
      `insert into public.product_images (product_id, position, storage_bucket, storage_path, public_path, alt, review_status,
         source_url, credit, license, license_url, licence_type, attribution_text, retrieved_on, intended_use,
         commercial_use_allowed, derivatives_allowed, share_alike_required, approved_by)
       select id, 20, $2, $3, $4, 'x', $1,
         'https://example.com/source', 'Credit', 'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/',
         'cc_by', 'Credit', '2026-12-01', 'display_unchanged', true, true, false, 'test reviewer'
       from public.products where legacy_id = 'samsung-galaxy-s25'`,
      [status, bucket, path, publicPath]
    );

  it("refuses an approved image that sits in the private bucket", async () => {
    await expect(insertImage("approved", "product-images-pending", "a/1.webp")).rejects.toThrow(/product_images_check/);
  });

  it("refuses a pending image in the public bucket", async () => {
    await expect(insertImage("pending", "product-images", "a/2.webp")).rejects.toThrow(/product_images_check/);
  });

  it("refuses a rejected image in the public bucket", async () => {
    await expect(insertImage("rejected", "product-images", "a/3.webp")).rejects.toThrow(/product_images_check/);
  });

  it("refuses an unknown bucket", async () => {
    await expect(insertImage("pending", "some-other-bucket", "a/4.webp")).rejects.toThrow(/product_images_check/);
  });

  it("accepts a pending image in the private bucket, which anonymous users cannot see", async () => {
    await insertImage("pending", "product-images-pending", "a/5.webp");
    const rows = await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from public.product_images where storage_path = 'a/5.webp'");
    expect(rows[0].n).toBe(0);
  });
});