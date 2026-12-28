import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLaunchEligible, loadValidatedCatalog, loadSourceCatalog } from "../../scripts/catalog/model";
import { diffProducts, publicScope, readCatalogRead } from "../../scripts/catalog/parity";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";
import type { Product } from "../../src/types";
import { getProducts } from "@/lib/data";

let db: SqlClient;
let counts: Awaited<ReturnType<typeof loadedDatabase>>["counts"];
let expected: Product[];

beforeAll(async () => {
  ({ db, counts } = await loadedDatabase());
  expected = loadValidatedCatalog().canonical;
}, 120000);

afterAll(async () => {
  await db?.close();
});

/** The JSON records the database is expected to hold: launched 2022 or later. */
function eligibleSource() {
  const source = loadSourceCatalog();
  return { ...source, products: source.products.filter(isLaunchEligible) };
}

describe("database counts match the JSON catalogue", () => {
  it("has the same number of products, brands, categories and retailers", () => {
    const source = eligibleSource();
    const full = loadSourceCatalog();
    expect(counts.products).toBe(source.products.length);
    expect(counts.brands).toBe(full.brands.length);
    expect(counts.categories).toBe(full.categories.length);
    expect(counts.retailers).toBe(full.retailers.length);
  });

  it("stores no legacy image rows, because the unlicensed collection was removed", () => {
    // The unlicensed legacy images were removed, so the import writes no legacy image rows.
    expect(counts.legacyImages).toBe(0);
  });

  it("stores one specification row per recorded field, including explicit unknowns", () => {
    const source = eligibleSource();
    const total = source.products.reduce((n, p) => n + Object.keys(p.specs).length, 0);
    expect(counts.specs).toBe(total);
  });

  it("stores one price row per product and per variant", () => {
    const source = eligibleSource();
    const variants = source.products.reduce((n, p) => n + (p.variants?.length ?? 0), 0);
    expect(counts.prices).toBe(source.products.length + variants);
    expect(counts.variants).toBe(variants);
  });
});

describe("database read model is identical to the JSON catalogue", () => {
  it("matches every product field for field, in catalogue order", async () => {
    const actual = await readCatalogRead(db);
    expect(diffProducts(publicScope(expected), actual)).toEqual([]);
  });

  it("matches the products the website builds at runtime", async () => {
    const actual = await readCatalogRead(db);
    const runtimeIds = getProducts().map((p) => p.id);
    expect(actual.map((p) => p.id)).toEqual(runtimeIds);
  });

  it("detects a planted difference, so the parity check is not vacuous", async () => {
    await db.exec("begin");
    try {
      await db.query(
        `update public.product_specs set value_number = value_number + 1
         where spec_key = 'battery_mah' and value_number is not null`
      );
      const diffs = diffProducts(publicScope(expected), await readCatalogRead(db));
      expect(diffs.length).toBeGreaterThan(0);
      expect(diffs.some((d) => d.field === "specs")).toBe(true);
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("no information is lost from the JSON records", () => {
  it("keeps every recorded value; only documented defaults are added", () => {
    const source = eligibleSource();
    const canonical = new Map(expected.map((p) => [p.id, p]));
    for (const raw of source.products) {
      const c = canonical.get(raw.id) as unknown as Record<string, unknown>;
      for (const key of Object.keys(raw)) {
        const rawValue = (raw as unknown as Record<string, unknown>)[key];
        if (rawValue === undefined) continue;
        if (key === "source") {
          expect(c.source).toEqual({ name: raw.source.name, url: raw.source.url ?? null });
          continue;
        }
        expect(c[key], `${raw.id}.${key}`).toEqual(rawValue);
      }
    }
  });
});

describe("duplicates are refused", () => {
  it("rejects a second product with the same id", async () => {
    await expect(
      db.query(
        `insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
           launched_on, source_name, data_compiled_on, catalogue_position)
         values ('apple-iphone-16', 'duplicate-x', 'apple', 'smartphones', 'x', 'x', 'x', 'unknown',
           '2024-01-01', 'x', '2024-01-01', 999)`
      )
    ).rejects.toThrow(/products_legacy_id_key|duplicate key/);
  });

  it("rejects a second product with the same brand and model in different case", async () => {
    await expect(
      db.query(
        `insert into public.products (legacy_id, slug, brand_id, category_id, name, model, overview, status,
           launched_on, source_name, data_compiled_on, catalogue_position)
         values ('apple-iphone-16-copy', 'apple-iphone-16-copy', 'apple', 'smartphones', 'iPhone 16', 'IPHONE 16',
           'x', 'unknown', '2024-01-01', 'x', '2024-01-01', 999)`
      )
    ).rejects.toThrow(/products_brand_model_key|duplicate key/);
  });
});

describe("integrity rules", () => {
  it("rejects a price marked unavailable that still has an amount", async () => {
    await expect(
      db.query(
        `insert into public.prices (product_id, amount, price_status, observed_on)
         select id, 1000, 'unavailable', '2024-01-01' from public.products limit 1`
      )
    ).rejects.toThrow(/prices_check/);
  });

  it("rejects a verified price without a source", async () => {
    await expect(
      db.query(
        `insert into public.prices (product_id, amount, price_status, observed_on)
         select id, 1000, 'verified', '2024-01-01' from public.products limit 1`
      )
    ).rejects.toThrow(/prices_check/);
  });

  it("rejects a spec attached to a product in a different category", async () => {
    await expect(
      db.query(
        `insert into public.product_specs (product_id, category_id, spec_key, value_number)
         select p.id, 'laptops', 'ram_gb', 8 from public.products p
         where p.category_id = 'smartphones' limit 1`
      )
    ).rejects.toThrow(/belongs to category|product_specs_category|spec_definitions/);
  });

  it("rejects a text value for a numeric specification", async () => {
    await db.exec("begin");
    try {
      await db.query(
        `delete from public.product_specs where spec_key = 'ram_gb'
           and product_id = (select id from public.products where legacy_id = 'apple-iphone-16')`
      );
      await expect(
        db.query(
          `insert into public.product_specs (product_id, category_id, spec_key, value_text)
           select id, 'smartphones', 'ram_gb', 'eight' from public.products where legacy_id = 'apple-iphone-16'`
        )
      ).rejects.toThrow(/must hold a number/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("rejects a non-https source link", async () => {
    await expect(
      db.query(`insert into public.sources (url, title) values ('http://example.com/a', 'x')`)
    ).rejects.toThrow(/sources_url_check/);
  });

  it("never stores a product price outside the allowed statuses", async () => {
    await expect(
      db.query(
        `insert into public.prices (product_id, amount, price_status, observed_on)
         select id, 1000, 'guessed', '2024-01-01' from public.products limit 1`
      )
    ).rejects.toThrow(/prices_price_status_check/);
  });
});
