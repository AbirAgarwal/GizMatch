import { afterEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { asRole, expectDenied, loadedDatabase } from "./harness";

/**
 * Column-level access for the public roles (migration 20261223000100). Every internal column is
 * tested by name, for both anon and authenticated, through the table itself. Allowed columns are
 * tested too, so a denial cannot be a broken query passing for a permission check.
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

const ROLES = ["anon", "authenticated"] as const;

const VARIANT_INTERNAL = [
  "verification_status",
  "identity_status",
  "parse_status",
  "configuration_key",
  "attributes",
  "ram_gb",
  "storage_gb",
  "colour",
  "connectivity",
  "processor",
  "gpu",
  "case_size_mm",
  "market_code",
  "last_seen_on",
  "updated_at",
];

const IMAGE_INTERNAL = [
  "approved_by",
  "licence_type",
  "attribution_text",
  "retrieved_on",
  "intended_use",
  "commercial_use_allowed",
  "derivatives_allowed",
  "share_alike_required",
  "permission_source_id",
  "variant_id",
];
// storage_bucket and storage_path are NOT internal: the public view returns them for approved images
// (the image URL needs them). They are granted on purpose, and the approved-only policy limits the rows.

describe("product_variants: only the public columns are readable", () => {
  for (const role of ROLES) {
    it(`${role} can read the public columns`, async () => {
      const db = await fresh();
      const rows = await asRole(db, role, "select id, product_id, position, label from public.product_variants limit 1");
      expect(rows.length).toBe(1);
    });

    it(`${role} is denied retired_at (a lifecycle date the public does not need)`, async () => {
      const db = await fresh();
      expect(await expectDenied(db, role, "select retired_at from public.product_variants limit 1")).toMatch(/permission denied/);
    });

    it(`${role} cannot read a retired variant at all, through the table or the view`, async () => {
      const db = await fresh();
      await db.exec(
        `update public.product_variants set retired_at = now()
         where id = (select v.id from public.product_variants v join public.products p on p.id = v.product_id
                     where p.legacy_id = 'apple-iphone-16' and v.position = 0)`
      );
      const retiredId = (
        await db.query<{ id: string }>(
          "select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = 'apple-iphone-16' and v.position = 0"
        )
      ).rows[0].id;
      const direct = await asRole<{ id: string }>(db, role, "select id from public.product_variants");
      expect(direct.map((r) => r.id)).not.toContain(retiredId);
      // The view must list one fewer variant than the product has in total: the retired one is missing.
      const { rows: [{ total }] } = await db.query<{ total: number }>(
        "select count(*)::int total from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = 'apple-iphone-16'"
      );
      const viewed = await asRole<{ product: { id: string; variants: unknown[] } }>(
        db,
        role,
        "select product from public.catalog_products where product->>'id' = 'apple-iphone-16'"
      );
      expect(viewed[0].product.variants.length).toBe(total - 1);
    });

    it.each(VARIANT_INTERNAL)(`${role} is denied the internal column %s`, async (column) => {
      const db = await fresh();
      expect(await expectDenied(db, role, `select ${column} from public.product_variants limit 1`)).toMatch(/permission denied/);
    });

    it(`${role} is denied select * on product_variants`, async () => {
      const db = await fresh();
      expect(await expectDenied(db, role, "select * from public.product_variants limit 1")).toMatch(/permission denied/);
    });
  }
});

describe("product_images: reviewer, approval and licence working fields are not readable", () => {
  for (const role of ROLES) {
    it(`${role} can read the public image columns`, async () => {
      const db = await fresh();
      const rows = await asRole(
        db,
        role,
        "select id, product_id, position, public_path, alt, source_url, credit, license, license_url, review_status from public.product_images limit 1"
      );
      expect(Array.isArray(rows)).toBe(true);
    });

    it.each(IMAGE_INTERNAL)(`${role} is denied the internal column %s`, async (column) => {
      const db = await fresh();
      expect(await expectDenied(db, role, `select ${column} from public.product_images limit 1`)).toMatch(/permission denied/);
    });

    it(`${role} is denied approved_by even when the image is approved`, async () => {
      const db = await fresh();
      expect(
        await expectDenied(db, role, "select approved_by from public.product_images where review_status = 'approved'")
      ).toMatch(/permission denied/);
    });
  }
});

describe("verification-only tables: no reader can see reviewer or evidence columns", () => {
  for (const role of ROLES) {
    for (const table of ["market_availability", "spec_facts", "variant_model_codes", "variant_listings"]) {
      it(`${role} is denied every column of ${table}`, async () => {
        const db = await fresh();
        expect(await expectDenied(db, role, `select * from public.${table}`)).toMatch(/permission denied/);
      });
    }
  }

  it("the reviewer column of market availability is denied by name as well", async () => {
    const db = await fresh();
    expect(await expectDenied(db, "anon", "select reviewer from public.market_availability")).toMatch(/permission denied/);
  });

  it("the reviewer column of spec facts is denied by name as well", async () => {
    const db = await fresh();
    expect(await expectDenied(db, "authenticated", "select reviewer from public.spec_facts")).toMatch(/permission denied/);
  });
});

describe("the public read model still works for anonymous readers", () => {
  it("catalog_products returns every published product through the restricted columns", async () => {
    const db = await fresh();
    const rows = await asRole<{ product: { id: string; variants: unknown[] } }>(db, "anon", "select product from public.catalog_products");
    expect(rows.length).toBeGreaterThan(0);
    for (const { product } of rows) expect(Array.isArray(product.variants)).toBe(true);
  });

  it("the public read model does not carry internal variant or reviewer fields", async () => {
    const db = await fresh();
    const rows = await asRole<{ product: Record<string, unknown> }>(db, "anon", "select product from public.catalog_products");
    const text = JSON.stringify(rows);
    for (const forbidden of ["verification_status", "verificationStatus", "identity_status", "configuration_key", "approved_by", "reviewer"]) {
      expect(text.includes(forbidden), forbidden).toBe(false);
    }
  });

  it("retired variants are still absent from the public read model", async () => {
    const db = await fresh();
    await db.exec(
      `update public.product_variants set retired_at = now()
       where id = (select v.id from public.product_variants v join public.products p on p.id = v.product_id
                   where p.legacy_id = 'apple-iphone-16' and v.position = 0)`
    );
    const rows = await asRole<{ product: { id: string; variants: { label: string }[] } }>(
      db,
      "anon",
      "select product from public.catalog_products where product->>'id' = 'apple-iphone-16'"
    );
    expect(rows[0].product.variants.length).toBeLessThan(
      (await db.query<{ n: number }>("select count(*)::int n from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = 'apple-iphone-16'")).rows[0].n
    );
  });
});

describe("variant_is_live: the public check reveals nothing about unpublished products", () => {
  it("anon gets true for a live variant of a published product, and false for the same variant once its product is unpublished", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const { rows } = await db.query<{ id: string }>(
      "select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = 'apple-iphone-16' order by v.position limit 1"
    );
    const id = rows[0].id;
    const live = await asRole<{ live: boolean }>(db, "anon", "select public.variant_is_live($1::uuid) as live", [id]);
    expect(live[0].live).toBe(true);
    await db.exec("update public.products set publication_status = 'draft' where legacy_id = 'apple-iphone-16'");
    const hidden = await asRole<{ live: boolean }>(db, "anon", "select public.variant_is_live($1::uuid) as live", [id]);
    expect(hidden[0].live).toBe(false);
  });
});
