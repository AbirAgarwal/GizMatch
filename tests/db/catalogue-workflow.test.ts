import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";
import {
  addListing,
  createProduct,
  createVariant,
  getCatalogueProduct,
  setProductSpecs,
  updateProductCore,
} from "@/server/catalogue-admin";
import { validateProduct } from "@/lib/catalogue-validation";

/**
 * The full administrator workflow against the real schema, as the catalogue admin role:
 * create a draft, add a variant, specifications and a retailer link, publish, check the public view, edit,
 * unpublish, and archive. The public view is read as the owner so the check is about what is published, not about roles.
 */
let db: SqlClient;
let brandId: string;
let retailerId: string;
const opened: SqlClient[] = [];
const TODAY = "2026-12-28";
const base = {
  name: "Workflow Phone",
  model: "WF-TEST-1",
  overview: "A test phone used only to check the administrator workflow in an isolated test database.",
  status: "current" as const,
  launchedOn: "2024-05-01",
  announcedOn: null,
  releaseRegion: "India",
};

beforeEach(async () => {
  const loaded = await loadedDatabase();
  db = loaded.db;
  opened.push(db);
  brandId = (await db.query<{ id: string }>("select id from public.brands order by id limit 1")).rows[0].id;
  retailerId = (await db.query<{ id: string }>("select id from public.retailers order by id limit 1")).rows[0].id;
  await db.exec("set role gizmatch_admin");
});

afterEach(async () => {
  for (const c of opened.splice(0)) {
    await c.exec("reset role").catch(() => undefined);
    await c.close();
  }
});

/** Whether the public catalogue view shows the product, read outside the administrator role. */
async function publicName(slug: string): Promise<string | null> {
  await db.exec("reset role");
  const { rows } = await db.query<{ product: { name: string } }>(
    "select product from public.catalog_products where product->>'slug' = $1",
    [slug]
  );
  await db.exec("set role gizmatch_admin");
  return rows[0]?.product.name ?? null;
}

describe("administrator product workflow, end to end", () => {
  it("creates, enriches, publishes, edits, unpublishes and archives a product without losing data", async () => {
    // 1. Create a draft.
    const id = await createProduct(
      db,
      { ...base, slug: "workflow-phone", brandId, categoryId: "smartphones", publicationStatus: "draft", sourceName: "Test fixture", sourceUrl: "https://example.com/source" },
      TODAY
    );
    expect(await publicName("workflow-phone")).toBeNull();

    // 2. Enter variant, specifications and a retailer link for that exact variant.
    const variantId = await createVariant(db, id, { label: "8 GB / 128 GB", ramGb: 8, storageGb: 128, colour: null, processor: null, gpu: null, connectivity: null, caseSizeMm: null, marketCode: null });
    await setProductSpecs(db, id, "smartphones", { battery_mah: 5000, os: "Android", charging_w: null });
    await addListing(db, id, variantId, { retailerId, productUrl: "https://www.amazon.in/dp/WFTEST0001", retailerSku: null, linkStatus: "unverified" });
    const draft = await getCatalogueProduct(db, id);
    expect(draft!.variants).toHaveLength(1);
    expect(draft!.variants[0].listings).toHaveLength(1);
    expect(await publicName("workflow-phone")).toBeNull();

    // 3. Publish. It must now appear publicly, with the same name.
    const publish = validateProduct({ ...base, publicationStatus: "published" });
    expect(publish.ok).toBe(true);
    if (publish.ok) expect(await updateProductCore(db, id, publish.value)).toBe(true);
    expect(await publicName("workflow-phone")).toBe("Workflow Phone");

    // 4. Edit. The public view must show the change.
    const edit = validateProduct({ ...base, name: "Workflow Phone Edited", publicationStatus: "published" });
    if (edit.ok) await updateProductCore(db, id, edit.value);
    expect(await publicName("workflow-phone")).toBe("Workflow Phone Edited");

    // 5. Unpublish returns it to draft, so it disappears from the public view but its data stays.
    const unpublish = validateProduct({ ...base, name: "Workflow Phone Edited", publicationStatus: "draft" });
    if (unpublish.ok) await updateProductCore(db, id, unpublish.value);
    expect(await publicName("workflow-phone")).toBeNull();
    expect((await getCatalogueProduct(db, id))!.variants).toHaveLength(1);

    // 6. Archive. It leaves the public catalogue and is kept, never deleted.
    const archive = validateProduct({ ...base, name: "Workflow Phone Edited", publicationStatus: "archived" });
    if (archive.ok) await updateProductCore(db, id, archive.value);
    expect(await publicName("workflow-phone")).toBeNull();
    expect(await getCatalogueProduct(db, id)).not.toBeNull();
  });

  it("refuses to publish a product launched before 2022, so the launch window holds", () => {
    const result = validateProduct({ ...base, launchedOn: "2021-06-01", publicationStatus: "published" });
    expect(result.ok).toBe(false);
  });

  it("refuses a duplicate slug while the first product exists", async () => {
    await createProduct(db, { ...base, slug: "workflow-dup", brandId, categoryId: "smartphones", publicationStatus: "draft", sourceName: "Test", sourceUrl: "https://example.com/a" }, TODAY);
    await expect(
      createProduct(db, { ...base, model: "WF-TEST-2", slug: "workflow-dup", brandId, categoryId: "smartphones", publicationStatus: "draft", sourceName: "Test", sourceUrl: "https://example.com/b" }, TODAY)
    ).rejects.toThrow();
  });
});
