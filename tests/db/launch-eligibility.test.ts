import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isLaunchEligible,
  loadSourceCatalog,
  loadValidatedCatalog,
  MIN_LAUNCH_DATE,
  validateCatalog,
} from "../../scripts/catalog/model";
import { loadCatalog } from "../../scripts/catalog/load";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase } from "../../scripts/catalog/db";
import { asRole, loadedDatabase } from "./harness";

const ARCHIVE_SLUGS = ["microsoft-xbox-series-s-512", "nintendo-switch-oled", "samsung-galaxy-s21"];
const ARCHIVE_MIGRATION = path.join(process.cwd(), "supabase", "migrations", "20261222000000_archive_pre_2022_products.sql");

describe("launch-year eligibility (2022 or later)", () => {
  it("uses 1 January 2022 as the minimum launch date", () => {
    expect(MIN_LAUNCH_DATE).toBe("2022-01-01");
    expect(isLaunchEligible({ launchedOn: "2021-12-31" })).toBe(false);
    expect(isLaunchEligible({ launchedOn: "2022-01-01" })).toBe(true);
  });

  it("the validated catalogue keeps 130 products, all launched in 2022 or later", () => {
    const { canonical } = loadValidatedCatalog();
    expect(canonical).toHaveLength(130);
    expect(canonical.every((p) => p.launchedOn >= "2022-01-01")).toBe(true);
    for (const slug of ARCHIVE_SLUGS) expect(canonical.some((p) => p.slug === slug)).toBe(false);
  });

  it("the loaded database publishes 130 products and none launched before 2022", async () => {
    const { db } = await loadedDatabase();
    const rows = await db.query<{ n: number; early: number }>(
      "select count(*)::int n, count(*) filter (where launched_on < date '2022-01-01')::int early from public.products where publication_status = 'published'"
    );
    expect(rows.rows[0]).toEqual({ n: 130, early: 0 });
    await db.close();
  });

  it("the archive migration archives exactly the three products, keeps their rows, and changes nothing else", async () => {
    const full = validateCatalog(loadSourceCatalog());
    expect(full.canonical).toHaveLength(133);

    const db = await openMemoryDatabase();
    await prepareSupabaseLikeDatabase(db);
    await migrate(db); // Runs the archive migration on an empty database: the guard must pass.
    await loadCatalog(db, full, { reconcile: false });

    const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
    const before = {
      products: await count("select count(*)::int n from public.products"),
      variants: await count("select count(*)::int n from public.product_variants"),
      prices: await count("select count(*)::int n from public.prices"),
      specs: await count("select count(*)::int n from public.product_specs"),
      retailerLinks: await count("select count(*)::int n from public.product_retailers"),
      images: await count("select count(*)::int n from public.product_images"),
      brands: await count("select count(*)::int n from public.brands"),
      retailers: await count("select count(*)::int n from public.retailers"),
      categories: await count("select count(*)::int n from public.categories"),
      sources: await count("select count(*)::int n from public.sources"),
    };
    expect(before.products).toBe(133);

    await db.exec(fs.readFileSync(ARCHIVE_MIGRATION, "utf8"));

    const archived = await db.query<{ slug: string }>(
      "select slug from public.products where publication_status = 'archived' order by slug"
    );
    expect(archived.rows.map((r) => r.slug)).toEqual(ARCHIVE_SLUGS);

    const publicSlugs = await asRole<{ slug: string }>(db, "anon", "select product->>'slug' as slug from public.catalog_products");
    expect(publicSlugs).toHaveLength(130);
    for (const slug of ARCHIVE_SLUGS) expect(publicSlugs.some((r) => r.slug === slug)).toBe(false);

    const after = {
      products: await count("select count(*)::int n from public.products"),
      variants: await count("select count(*)::int n from public.product_variants"),
      prices: await count("select count(*)::int n from public.prices"),
      specs: await count("select count(*)::int n from public.product_specs"),
      retailerLinks: await count("select count(*)::int n from public.product_retailers"),
      images: await count("select count(*)::int n from public.product_images"),
      brands: await count("select count(*)::int n from public.brands"),
      retailers: await count("select count(*)::int n from public.retailers"),
      categories: await count("select count(*)::int n from public.categories"),
      sources: await count("select count(*)::int n from public.sources"),
    };
    expect(after).toEqual(before);

    await db.close();
  });

  it("the archive migration refuses to run when a listed product exists but is not archived", async () => {
    const full = validateCatalog(loadSourceCatalog());
    const db = await openMemoryDatabase();
    await prepareSupabaseLikeDatabase(db);
    await migrate(db);
    await loadCatalog(db, full, { reconcile: false });
    // Make one listed product ineligible by date, so the update cannot archive it.
    await db.exec("update public.products set launched_on = date '2023-01-01' where slug = 'nintendo-switch-oled'");
    await expect(db.exec(fs.readFileSync(ARCHIVE_MIGRATION, "utf8"))).rejects.toThrow(/archive 2022 rule/);
    await db.close();
  });
});
