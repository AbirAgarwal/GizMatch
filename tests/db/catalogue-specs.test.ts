import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";
import { CatalogueError, duplicateProduct, getCatalogueProduct, getProductSpecs, setProductSpecs } from "@/server/catalogue-admin";

/**
 * Specification writes as the catalogue admin role, against the real schema and its triggers.
 */
let db: SqlClient;
let phoneId: string;
let laptopId: string;
const opened: SqlClient[] = [];

beforeEach(async () => {
  const loaded = await loadedDatabase();
  db = loaded.db;
  opened.push(db);
  const phone = await db.query<{ id: string }>("select id from public.products where category_id = 'smartphones' order by catalogue_position limit 1");
  phoneId = phone.rows[0].id;
  const laptop = await db.query<{ id: string }>("select id from public.products where category_id = 'laptops' order by catalogue_position limit 1");
  laptopId = laptop.rows[0]?.id ?? phoneId;
  await db.exec("set role gizmatch_admin");
});

afterEach(async () => {
  for (const c of opened.splice(0)) {
    await c.exec("reset role").catch(() => undefined);
    await c.close();
  }
});

async function storedSpecs(productId: string): Promise<Record<string, unknown>> {
  const { rows } = await db.query<{ spec_key: string; value_number: number | null; value_text: string | null; value_boolean: boolean | null }>(
    "select spec_key, value_number, value_text, value_boolean from public.product_specs where product_id = $1",
    [productId]
  );
  return Object.fromEntries(rows.map((r) => [r.spec_key, r.value_number !== null ? Number(r.value_number) : (r.value_text ?? r.value_boolean)]));
}

describe("administrator writes to smartphone specifications", () => {
  it("stores typed values and reads them back", async () => {
    await setProductSpecs(db, phoneId, "smartphones", { battery_mah: 5000, wireless_charging: true, os: "Android" });
    const s = await storedSpecs(phoneId);
    expect(s.battery_mah).toBe(5000);
    expect(s.wireless_charging).toBe(true);
    expect(s.os).toBe("Android");
  });

  it("removes a value when it is set to unknown, and never stores a guess", async () => {
    await setProductSpecs(db, phoneId, "smartphones", { charging_w: 25 });
    await setProductSpecs(db, phoneId, "smartphones", { charging_w: null });
    expect((await storedSpecs(phoneId)).charging_w).toBeUndefined();
  });

  it("changes an existing value in place", async () => {
    await setProductSpecs(db, phoneId, "smartphones", { refresh_hz: 60 });
    await setProductSpecs(db, phoneId, "smartphones", { refresh_hz: 120 });
    expect((await storedSpecs(phoneId)).refresh_hz).toBe(120);
  });

  it("refuses a laptop-only field on a phone, with a safe error", async () => {
    await expect(setProductSpecs(db, phoneId, "smartphones", { battery_wh: 52 })).rejects.toBeInstanceOf(CatalogueError);
  });

  it("refuses a value of the wrong type, as the database does", async () => {
    await expect(setProductSpecs(db, phoneId, "smartphones", { battery_mah: "lots" as unknown as number })).rejects.toBeInstanceOf(CatalogueError);
  });

  it("does not write a phone field to a product in another category", async () => {
    if (laptopId === phoneId) return;
    await expect(setProductSpecs(db, laptopId, "smartphones", { battery_mah: 5000 })).rejects.toBeInstanceOf(CatalogueError);
  });
});

describe("duplicating a product as a template", () => {
  it("makes a draft with the same specifications and live variants, and copies no links or prices", async () => {
    await setProductSpecs(db, phoneId, "smartphones", { battery_mah: 4500, os: "Android" });
    const source = await getCatalogueProduct(db, phoneId);
    const liveVariants = source!.variants.filter((v) => !v.retiredAt).length;
    const newId = await duplicateProduct(db, phoneId, { slug: "copy-template-phone", name: "Template phone (copy)", model: "TEMPLATE-COPY-1" }, "2026-12-28");
    expect(newId).toBeTruthy();
    const copy = await getCatalogueProduct(db, newId!);
    expect(copy!.product.publicationStatus).toBe("draft");
    expect(copy!.product.status).toBe("unknown");
    expect(copy!.variants.filter((v) => !v.retiredAt)).toHaveLength(liveVariants);
    expect(copy!.variants.every((v) => v.listings.length === 0 && v.prices.length === 0)).toBe(true);
    const specs = await getProductSpecs(db, newId!);
    expect(specs.battery_mah).toBe(4500);
    expect(specs.os).toBe("Android");
  });

  it("refuses a duplicate slug, so an existing product is never overwritten", async () => {
    await duplicateProduct(db, phoneId, { slug: "copy-dup-check", name: "First copy", model: "DUP-CHECK-1" }, "2026-12-28");
    await expect(duplicateProduct(db, phoneId, { slug: "copy-dup-check", name: "Second copy", model: "DUP-CHECK-2" }, "2026-12-28")).rejects.toBeInstanceOf(CatalogueError);
  });

  it("returns null for a product that does not exist", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    expect(await duplicateProduct(db, missing, { slug: "copy-missing", name: "Missing", model: "MISSING-1" }, "2026-12-28")).toBeNull();
  });
});
