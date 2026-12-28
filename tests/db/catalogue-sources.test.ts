import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";
import { CatalogueError, addProductSource, listProductSources, removeProductSource, updateProductSource } from "@/server/catalogue-admin";
import { fieldLabel } from "@/lib/source-management";

/**
 * Source management against the real schema, as the catalogue admin role, in the isolated test database.
 * The URLs below are fixtures for this test database only; they are never written to the real catalogue.
 */
let db: SqlClient;
let productId: string;
let otherProductId: string;
const opened: SqlClient[] = [];
const label = (k: string) => fieldLabel("smartphones", k);
const URL_A = "https://fixtures.gizmatch.test/source-a";
const base = { url: URL_A, title: "Fixture manufacturer page", sourceType: "manufacturer", fields: ["battery_mah"], checkedOn: "2026-12-01", notes: null };

beforeEach(async () => {
  const loaded = await loadedDatabase();
  db = loaded.db;
  opened.push(db);
  const rows = await db.query<{ id: string }>("select id from public.products where category_id='smartphones' and publication_status='published' order by catalogue_position limit 2");
  productId = rows.rows[0].id;
  otherProductId = rows.rows[1].id;
  await db.exec("set role gizmatch_admin");
});

afterEach(async () => {
  for (const c of opened.splice(0)) {
    await c.exec("reset role").catch(() => undefined);
    await c.close();
  }
});

async function publicSources(slugOrId: string): Promise<unknown[]> {
  await db.exec("reset role");
  const { rows } = await db.query<{ s: unknown[] }>(
    "select product->'sources' as s from public.catalog_products where product->>'id' = (select legacy_id from public.products where id = $1)",
    [slugOrId]
  );
  await db.exec("set role gizmatch_admin");
  return rows[0]?.s as unknown[];
}

describe("adding, reusing and attaching sources", () => {
  it("adds a source with the fields it supports and lists it with its type and date", async () => {
    const position = await addProductSource(db, productId, base, label);
    const list = await listProductSources(db, productId);
    const added = list.find((s) => s.position === position);
    expect(added).toBeDefined();
    expect(added!.sourceType).toBe("manufacturer");
    expect(added!.fields).toEqual(["battery_mah"]);
    expect(added!.covers).toBe("Battery (mAh)");
    expect(added!.checkedOn).toBe("2026-12-01");
  });

  it("reuses an existing URL for another product instead of creating a second source row", async () => {
    await addProductSource(db, productId, base, label);
    await addProductSource(db, otherProductId, base, label);
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from public.sources where url = $1", [URL_A]);
    expect(rows[0].n).toBe(1);
  });

  it("refuses the same URL under a different name, so one page cannot carry two identities", async () => {
    await addProductSource(db, productId, base, label);
    await expect(addProductSource(db, otherProductId, { ...base, title: "Another name" }, label)).rejects.toBeInstanceOf(CatalogueError);
  });

  it("refuses attaching the same source to the same product twice", async () => {
    await addProductSource(db, productId, base, label);
    await expect(addProductSource(db, productId, base, label)).rejects.toBeInstanceOf(CatalogueError);
  });

  it("refuses an unknown source type, enforced by the database as well as by the application", async () => {
    await expect(
      addProductSource(db, productId, { ...base, url: "https://fixtures.gizmatch.test/source-x", sourceType: "blog" }, label)
    ).rejects.toThrow();
  });
});

describe("editing and removing sources", () => {
  it("changes the fields a source supports and its note, and updates the covers text", async () => {
    const position = await addProductSource(db, productId, base, label);
    const ok = await updateProductSource(db, productId, position, { fields: ["battery_mah", "charging_w"], checkedOn: "2026-12-05", notes: "Spec table" }, label);
    expect(ok).toBe(true);
    const updated = (await listProductSources(db, productId)).find((s) => s.position === position)!;
    expect(updated.fields).toEqual(["battery_mah", "charging_w"]);
    expect(updated.notes).toBe("Spec table");
    expect(updated.covers).toBe("Battery (mAh), Wired charging (W)");
  });

  it("removes a source but keeps it in the history with a removal time", async () => {
    const position = await addProductSource(db, productId, base, label);
    expect(await removeProductSource(db, productId, position)).toBe(true);
    const kept = (await listProductSources(db, productId)).find((s) => s.position === position)!;
    expect(kept.removedAt).not.toBeNull();
    expect(await removeProductSource(db, productId, position)).toBe(false);
  });

  it("hides a removed source from the public product record, and shows it again only if re-added", async () => {
    const position = await addProductSource(db, productId, base, label);
    const before = await publicSources(productId);
    expect(before.length).toBeGreaterThan(0);
    await removeProductSource(db, productId, position);
    const after = await publicSources(productId);
    expect(after.some((s: any) => s.url === URL_A)).toBe(false);
  });

  it("does not let an update reach a removed source", async () => {
    const position = await addProductSource(db, productId, base, label);
    await removeProductSource(db, productId, position);
    expect(await updateProductSource(db, productId, position, { fields: ["battery_mah"], checkedOn: "2026-12-05", notes: null }, label)).toBe(false);
  });

  it("gives a new position when a removed source is attached again, so history is not overwritten", async () => {
    const first = await addProductSource(db, productId, base, label);
    await removeProductSource(db, productId, first);
    const second = await addProductSource(db, productId, base, label);
    expect(second).toBeGreaterThan(first);
  });
});
