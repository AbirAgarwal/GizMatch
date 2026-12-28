import { afterEach, describe, expect, it } from "vitest";
import { loadValidatedCatalog, type ValidatedCatalog } from "../../scripts/catalog/model";
import { loadCatalog } from "../../scripts/catalog/load";
import { readCatalogRead, diffProducts, publicScope } from "../../scripts/catalog/parity";
import type { SqlClient } from "../../scripts/catalog/db";
import { asRole, expectDenied, loadedDatabase } from "./harness";
import type { Product } from "../../src/types";

const opened: SqlClient[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

async function fresh(): Promise<{ db: SqlClient; catalog: ValidatedCatalog }> {
  const { db } = await loadedDatabase();
  opened.push(db);
  return { db, catalog: loadValidatedCatalog() };
}

/** A copy of the catalogue with one product changed. The original is never modified. */
function withProduct(catalog: ValidatedCatalog, id: string, change: (p: Product) => Product): ValidatedCatalog {
  return {
    ...catalog,
    canonical: catalog.canonical.map((p) => (p.id === id ? change(structuredClone(p)) : p)),
  };
}

async function variantIds(db: SqlClient) {
  const { rows } = await db.query<{ id: string; label: string; configuration_key: string; retired: boolean }>(
    `select v.id, v.label, v.configuration_key, (v.retired_at is not null) as retired
     from public.product_variants v join public.products p on p.id = v.product_id
     where p.legacy_id = 'apple-iphone-16' order by v.label`
  );
  return rows;
}

async function countOf(db: SqlClient, sql: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`);
  return rows[0].n;
}

describe("repeat imports are idempotent", () => {
  it("keeps every variant's stable id across a reconcile", async () => {
    const { db, catalog } = await fresh();
    const before = await variantIds(db);
    expect(before.length).toBeGreaterThan(0);
    await loadCatalog(db, catalog, { reconcile: true });
    expect(await variantIds(db)).toEqual(before);
  });

  it("creates no duplicate variants, prices or specifications on repeated reconciles", async () => {
    const { db, catalog } = await fresh();
    const first = {
      variants: await countOf(db, "public.product_variants"),
      prices: await countOf(db, "public.prices"),
      specs: await countOf(db, "public.product_specs"),
      retailers: await countOf(db, "public.product_retailers"),
    };
    for (let i = 0; i < 3; i++) await loadCatalog(db, catalog, { reconcile: true });
    expect({
      variants: await countOf(db, "public.product_variants"),
      prices: await countOf(db, "public.prices"),
      specs: await countOf(db, "public.product_specs"),
      retailers: await countOf(db, "public.product_retailers"),
    }).toEqual(first);
  });

  it("the public read model is unchanged after repeated reconciles", async () => {
    const { db, catalog } = await fresh();
    const expected = publicScope(catalog.canonical);
    await loadCatalog(db, catalog, { reconcile: true });
    await loadCatalog(db, catalog, { reconcile: true });
    expect(diffProducts(expected, await readCatalogRead(db))).toEqual([]);
  });
});

describe("verified values are protected", () => {
  it("refuses an unverified import that would replace a verified price, and writes nothing", async () => {
    const { db, catalog } = await fresh();
    const { rows: src } = await db.query<{ id: string }>("select id from public.sources limit 1");
    await db.query(
      `update public.prices set price_status = 'verified', amount = 79900, source_id = $1
       where product_id = (select id from public.products where legacy_id = 'apple-iphone-16')
         and variant_id is null and retailer_id is null`,
      [src[0].id]
    );
    const changed = withProduct(catalog, "apple-iphone-16", (p) => ({ ...p, startingPriceINR: 70000, priceStatus: "sample" }));
    await expect(loadCatalog(db, changed, { reconcile: true, acceptChanges: true })).rejects.toThrow(/verified price/);
    const { rows } = await db.query<{ amount: number }>(
      `select amount::float8 as amount from public.prices
       where product_id = (select id from public.products where legacy_id = 'apple-iphone-16')
         and variant_id is null and retailer_id is null and price_status = 'verified'`
    );
    expect(rows[0].amount).toBe(79900);
  });

  it("the database itself refuses to change a verified price", async () => {
    const { db } = await fresh();
    await db.query(`insert into public.prices (product_id, region, currency, amount, price_status, observed_on) select id, 'IN', 'INR', 79900, 'sample', '2026-12-01' from public.products where legacy_id = 'apple-iphone-16'`);
    const { rows: src } = await db.query<{ id: string }>("select id from public.sources limit 1");
    await db.query(
      `update public.prices set price_status = 'verified', amount = 79900, source_id = $1
       where price_status = 'sample' and variant_id is null and retailer_id is null
         and product_id = (select id from public.products where legacy_id = 'apple-iphone-16')`,
      [src[0].id]
    );
    await expect(
      db.query(`update public.prices set amount = 1 where price_status = 'verified'`)
    ).rejects.toThrow(/cannot be changed/);
  });

  it("refuses a reconcile that drops a verified variant from the JSON", async () => {
    const { db, catalog } = await fresh();
    const target = (await variantIds(db))[0];
    await db.query("update public.product_variants set verification_status = 'verified' where id = $1", [target.id]);
    const dropped = withProduct(catalog, "apple-iphone-16", (p) => ({
      ...p,
      variants: (p.variants ?? []).filter((v) => v.label !== target.label),
    }));
    await expect(loadCatalog(db, dropped, { reconcile: true, acceptChanges: true })).rejects.toThrow(/is missing from the JSON/);
  });

  it("the database refuses to change a verified variant's label", async () => {
    const { db } = await fresh();
    const { rows } = await db.query<{ label: string }>("select label from public.product_variants limit 1");
    const label = rows[0].label;
    await db.query("update public.product_variants set verification_status = 'verified' where label = $1", [label]);
    await expect(
      db.query("update public.product_variants set label = 'Renamed' where label = $1", [label])
    ).rejects.toThrow(/cannot be changed/);
  });
});

describe("removed and changed records", () => {
  it("retires a variant the JSON drops instead of deleting it", async () => {
    const { db, catalog } = await fresh();
    const before = await variantIds(db);
    const dropped = before[before.length - 1];
    const next = withProduct(catalog, "apple-iphone-16", (p) => ({
      ...p,
      variants: (p.variants ?? []).filter((v) => v.label !== dropped.label),
    }));
    await loadCatalog(db, next, { reconcile: true, acceptChanges: true });
    const after = await variantIds(db);
    const kept = after.find((v) => v.id === dropped.id);
    expect(kept).toBeDefined();
    expect(kept!.retired).toBe(true);
  });

  it("records the retirement in the verification history", async () => {
    const { db, catalog } = await fresh();
    const before = await variantIds(db);
    const dropped = before[before.length - 1];
    const next = withProduct(catalog, "apple-iphone-16", (p) => ({
      ...p,
      variants: (p.variants ?? []).filter((v) => v.label !== dropped.label),
    }));
    await loadCatalog(db, next, { reconcile: true, acceptChanges: true });
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.verification_events
       where entity_id = $1 and field = 'retired_at' and new_value = 'retired' and reviewer = 'importer'`,
      [dropped.id]
    );
    expect(rows[0].n).toBe(1);
  });

  it("a retired variant no longer appears on the public read model", async () => {
    const { db, catalog } = await fresh();
    const before = await variantIds(db);
    const dropped = before[before.length - 1];
    const next = withProduct(catalog, "apple-iphone-16", (p) => ({
      ...p,
      variants: (p.variants ?? []).filter((v) => v.label !== dropped.label),
    }));
    await loadCatalog(db, next, { reconcile: true, acceptChanges: true });
    const [product] = (await readCatalogRead(db)).filter((p) => p.id === "apple-iphone-16");
    expect(product.variants.map((v) => v.label)).not.toContain(dropped.label);
  });

  it("a verified variant that was retired is never revived silently: the import stops with a conflict", async () => {
    const { db, catalog } = await fresh();
    const target = (await variantIds(db)).find((v) => v.label !== "")!;
    // The variant was retired while unverified, and a reviewer verified it afterwards. (Retiring a
    // verified variant is itself a protected change, so the order matters.)
    await db.query("update public.product_variants set retired_at = now() where id = $1", [target.id]);
    await db.query("update public.product_variants set verification_status = 'verified' where id = $1", [target.id]);
    // The JSON lists it again.
    await expect(loadCatalog(db, catalog, { reconcile: true, acceptChanges: true })).rejects.toThrow(
      /was retired and is listed again/
    );
    // Nothing was written: the variant is still retired and no "retired -> active" history row exists.
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.verification_events
       where entity_id = $1 and field = 'retired_at' and new_value = 'active'`,
      [target.id]
    );
    expect(rows[0].n).toBe(0);
    expect((await variantIds(db)).find((v) => v.id === target.id)!.retired).toBe(true);
  });

  it("the verification history cannot be changed or deleted", async () => {
    const { db } = await fresh();
    await db.query(
      `insert into public.verification_events (entity_type, entity_id, field, reviewer, note)
       select 'product', id, 'test', 'test reviewer', 'seed' from public.products limit 1`
    );
    await expect(db.query("update public.verification_events set note = 'changed'")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from public.verification_events")).rejects.toThrow(/append-only/);
  });
});

describe("the importer runs as a least-privilege role", () => {
  it("can reconcile the catalogue as gizmatch_importer", async () => {
    const { db, catalog } = await fresh();
    await db.exec("set role gizmatch_importer");
    try {
      await loadCatalog(db, catalog, { reconcile: true });
    } finally {
      await db.exec("reset role");
    }
    expect(diffProducts(publicScope(catalog.canonical), await readCatalogRead(db))).toEqual([]);
  });

  it("cannot delete a price, a variant or a product", async () => {
    const { db } = await fresh();
    for (const sql of [
      "delete from public.prices",
      "delete from public.product_variants",
      "delete from public.products",
    ]) {
      await db.exec("set role gizmatch_importer");
      try {
        await expect(db.query(sql)).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("reset role");
      }
    }
  });

  it("cannot change whether a product is published", async () => {
    const { db } = await fresh();
    await db.exec("set role gizmatch_importer");
    try {
      await expect(db.query("update public.products set publication_status = 'published'")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

});

describe("anonymous readers see only what is verified or approved", () => {
  it("cannot read a price that is not verified", async () => {
    const { db } = await fresh();
    expect(await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from public.prices where price_status <> 'verified'"))
      .toEqual([{ n: 0 }]);
  });

  it("cannot read a retailer score or review count", async () => {
    const { db } = await fresh();
    expect(await expectDenied(db, "anon", "select score from public.product_retailer_ratings")).toMatch(/permission denied/);
    expect(await expectDenied(db, "anon", "select review_count from public.product_retailer_ratings")).toMatch(/permission denied/);
  });

  it("cannot read a legacy or unapproved image", async () => {
    const { db } = await fresh();
    expect(await asRole<{ n: number }>(db, "anon",
      "select count(*)::int as n from public.product_images where review_status <> 'approved'")).toEqual([{ n: 0 }]);
  });

  it("cannot read the verification history", async () => {
    const { db } = await fresh();
    expect(await expectDenied(db, "anon", "select * from public.verification_events")).toMatch(/permission denied/);
  });

  it("anonymous and signed-in readers are denied the verification-only tables altogether", async () => {
    const { db } = await fresh();
    for (const role of ["anon", "authenticated"] as const) {
      for (const table of ["market_availability", "spec_facts", "variant_model_codes", "variant_listings"]) {
        expect(await expectDenied(db, role, `select count(*) from public.${table}`), `${role} ${table}`).toMatch(/permission denied/);
      }
    }
  });

  it("the public read model carries no unverified price, score or count", async () => {
    const { db } = await fresh();
    const rows = await asRole<{ product: Product }>(db, "anon", "select product from public.catalog_products");
    expect(rows.length).toBeGreaterThan(0);
    for (const { product } of rows) {
      expect(product.startingPriceINR).toBeNull();
      expect(product.variants.every((v) => v.priceINR === null)).toBe(true);
      expect(product.images).toEqual([]);
      expect(product.retailerRatings.every((r) => r.score === null && r.reviewCount === null)).toBe(true);
    }
  });

  it("anonymous readers cannot write to the new tables", async () => {
    const { db } = await fresh();
    for (const sql of [
      "insert into public.variant_listings (variant_id, retailer_id, product_url) select id, 'amazon-in', 'https://example.com' from public.product_variants limit 1",
      "insert into public.verification_events (entity_type, entity_id, field, reviewer) values ('product', gen_random_uuid(), 'x', 'x')",
      "update public.product_variants set label = label",
      "delete from public.market_availability",
    ]) {
      expect(await expectDenied(db, "anon", sql)).toMatch(/permission denied|row-level security/);
    }
  });
});

describe("new supporting tables enforce their rules", () => {
  it("refuses a market status that is not 'unknown' without evidence", async () => {
    const { db } = await fresh();
    await expect(
      db.query(
        `insert into public.market_availability (product_id, market_code, status)
         select id, 'IN', 'confirmed_available' from public.products limit 1`
      )
    ).rejects.toThrow(/check constraint/);
  });

  it("accepts an 'unknown' market status, which is the default for a product with no evidence", async () => {
    const { db } = await fresh();
    await db.query(
      `insert into public.market_availability (product_id, market_code, status)
       select id, 'IN', 'unknown' from public.products limit 1`
    );
    expect(await countOf(db, "public.market_availability")).toBe(1);
  });

  it("refuses a verified model code without a source", async () => {
    const { db } = await fresh();
    await expect(
      db.query(
        `insert into public.variant_model_codes (variant_id, code, verification_status)
         select id, 'XX0000', 'verified' from public.product_variants limit 1`
      )
    ).rejects.toThrow(/check constraint/);
  });

  it("refuses an approved image whose licence record is incomplete", async () => {
    const { db } = await fresh();
    await expect(
      db.query(
        `insert into public.product_images (product_id, position, storage_bucket, storage_path, alt, review_status, licence_type)
         select id, 90, 'product-images', 'x/90.webp', 'x', 'approved', 'cc_by' from public.products limit 1`
      )
    ).rejects.toThrow(/product_images_approved_licence_complete/);
  });
});
