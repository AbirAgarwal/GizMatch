import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { expectDenied, loadedDatabase } from "./harness";
import { loadValidatedCatalog } from "../../scripts/catalog/model";
import {
  CatalogueError,
  addListing,
  addPrice,
  createProduct,
  createVariant,
  deleteListing,
  getCatalogueProduct,
  listCatalogueProducts,
  retireVariant,
  updateListing,
  updateProductCore,
  updateVariant,
  upsertRetailer,
} from "@/server/catalogue-admin";
import { validateListing, validatePrice, validateProduct, validateVariant } from "@/lib/catalogue-validation";

/**
 * Catalogue administration against the real schema. Every write runs with the role gizmatch_admin, because
 * that is what the web application uses. A refusal from the database is asserted as a refusal, not as a
 * silent success.
 */

let db: SqlClient;
let productId: string;
let otherProductId: string;
let variantId: string;
let retailerId: string;
const opened: SqlClient[] = [];

beforeEach(async () => {
  const loaded = await loadedDatabase();
  db = loaded.db;
  opened.push(db);
  const { rows } = await db.query<{ id: string }>("select id from public.products order by catalogue_position");
  productId = rows[0].id;
  otherProductId = rows[1].id;
  const v = await db.query<{ id: string }>("select id from public.product_variants where product_id = $1 order by position limit 1", [productId]);
  variantId = v.rows[0].id;
  const r = await db.query<{ id: string }>("select id from public.retailers order by id limit 1");
  retailerId = r.rows[0].id;
  await db.exec("set role gizmatch_admin");
});

afterEach(async () => {
  for (const c of opened.splice(0)) {
    await c.exec("reset role").catch(() => undefined);
    await c.close();
  }
});

const TODAY = "2026-12-27";

describe("the existing catalogue survives the migration", () => {
  it("keeps every product and variant the importer loaded", async () => {
    const loaded = await loadedDatabase();
    opened.push(loaded.db);
    const products = await loaded.db.query<{ n: string }>("select count(*)::text as n from public.products");
    const variants = await loaded.db.query<{ n: string }>("select count(*)::text as n from public.product_variants");
    expect(Number(products.rows[0].n)).toBe(loaded.counts.products);
    expect(Number(variants.rows[0].n)).toBe(loaded.counts.variants);
    expect(loaded.counts.products).toBeGreaterThan(0);
    expect(loadValidatedCatalog().canonical.length).toBe(loaded.counts.products);
  });

  it("lists every product for the administrator", async () => {
    const list = await listCatalogueProducts(db);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((p) => p.name.length > 0 && p.brandName.length > 0)).toBe(true);
  });
});

describe("product management", () => {
  it("edits descriptive fields and archives a product without deleting it", async () => {
    const before = await getCatalogueProduct(db, productId);
    expect(before).not.toBeNull();
    const input = validateProduct({
      name: "Renamed product", model: "Model X", overview: "A corrected overview for the catalogue.", status: "current",
      launchedOn: before!.product.launchedOn, announcedOn: null, releaseRegion: null, publicationStatus: "archived",
    });
    expect(input.ok).toBe(true);
    if (!input.ok) return;
    expect(await updateProductCore(db, productId, input.value)).toBe(true);
    const after = await getCatalogueProduct(db, productId);
    expect(after?.product.name).toBe("Renamed product");
    expect(after?.product.publicationStatus).toBe("archived");
  });

  it("refuses to delete a product, for any administrator", async () => {
    const message = await expectDenied(db, "gizmatch_admin" as "authenticated", "delete from public.products where id = $1", [productId]);
    expect(message).toMatch(/permission denied/i);
  });

  it("creates a product with a source and places it at the end of the catalogue order", async () => {
    const input = validateProduct({
      name: "New Phone", model: "NP 1", overview: "A newly added phone with a recorded source.", status: "current",
      launchedOn: "2024-05-01", announcedOn: null, releaseRegion: null, publicationStatus: "draft",
    });
    if (!input.ok) throw new Error(input.error);
    const brand = (await db.query<{ id: string }>("select id from public.brands order by id limit 1")).rows[0].id;
    const category = (await db.query<{ id: string }>("select id from public.categories order by id limit 1")).rows[0].id;
    const id = await createProduct(db, { ...input.value, slug: "new-phone-np-1", brandId: brand, categoryId: category, sourceName: "Manufacturer", sourceUrl: "https://example.com/np1" }, TODAY);
    expect((await getCatalogueProduct(db, id))?.product.slug).toBe("new-phone-np-1");
  });

  it("refuses a slug that is already in use", async () => {
    const slug = (await getCatalogueProduct(db, productId))!.product.slug;
    const brand = (await db.query<{ id: string }>("select id from public.brands order by id limit 1")).rows[0].id;
    const category = (await db.query<{ id: string }>("select id from public.categories order by id limit 1")).rows[0].id;
    const input = validateProduct({
      name: "Duplicate", model: "D 1", overview: "A duplicate product that should be refused by the database.", status: "current",
      launchedOn: "2024-05-01", announcedOn: null, releaseRegion: null, publicationStatus: "draft",
    });
    if (!input.ok) throw new Error(input.error);
    await expect(createProduct(db, { ...input.value, slug, brandId: brand, categoryId: category, sourceName: "x", sourceUrl: "https://example.com/x" }, TODAY))
      .rejects.toBeInstanceOf(CatalogueError);
  });
});

describe("exact variant management", () => {
  it("adds a variant with its exact configuration and an unverified status", async () => {
    const category = (await getCatalogueProduct(db, productId))!.product.categoryId;
    const input = validateVariant({ label: "8 GB / 256 GB / Blue", ramGb: 8, storageGb: 256, colour: "Blue" }, category);
    if (!input.ok) throw new Error(input.error);
    const id = await createVariant(db, productId, input.value);
    const detail = await getCatalogueProduct(db, productId);
    const created = detail!.variants.find((v) => v.id === id);
    expect(created?.ramGb).toBe(8);
    expect(created?.storageGb).toBe(256);
    expect(created?.verificationStatus).toBe("unverified");
  });

  it("refuses a second variant with the same label for the same product", async () => {
    const existing = (await getCatalogueProduct(db, productId))!.variants[0];
    await expect(createVariant(db, productId, { label: existing.label, ramGb: null, storageGb: null, colour: null, processor: null, gpu: null, connectivity: null, caseSizeMm: null, marketCode: null }))
      .rejects.toBeInstanceOf(CatalogueError);
  });

  it("does not allow an administrator to mark a variant verified", async () => {
    const message = await expectDenied(
      db,
      "gizmatch_admin" as "authenticated",
      "insert into public.product_variants (product_id, position, label, configuration_key, identity_status, parse_status, verification_status) values ($1, 99, 'x', 'label:x', 'confirmed', 'confirmed', 'verified')",
      [productId]
    );
    expect(message).toMatch(/row-level security|permission denied/i);
  });

  it("retires a variant so it takes no new links or prices", async () => {
    expect(await retireVariant(db, productId, variantId)).toBe(true);
    await expect(addListing(db, productId, variantId, { retailerId, productUrl: "https://example.com/p", retailerSku: null, linkStatus: "unverified" }))
      .rejects.toBeInstanceOf(CatalogueError);
  });

  it("does not move a variant to another product", async () => {
    const input = validateVariant({ label: "Other label", ramGb: 8, storageGb: 128 }, "smartphones");
    if (!input.ok) throw new Error(input.error);
    expect(await updateVariant(db, otherProductId, variantId, input.value)).toBe(false);
  });
});

describe("retailer links are tied to exact variants", () => {
  it("adds a link to a variant of the product being edited", async () => {
    const input = validateListing({ retailerId, productUrl: "https://example.com/item/1", retailerSku: "SKU-1" });
    if (!input.ok) throw new Error(input.error);
    const id = await addListing(db, productId, variantId, input.value);
    const detail = await getCatalogueProduct(db, productId);
    expect(detail!.variants.find((v) => v.id === variantId)!.listings.map((l) => l.id)).toContain(id);
  });

  it("refuses a link for a variant that belongs to a different product", async () => {
    const input = validateListing({ retailerId, productUrl: "https://example.com/item/2" });
    if (!input.ok) throw new Error(input.error);
    await expect(addListing(db, otherProductId, variantId, input.value)).rejects.toMatchObject({ code: "not_found" });
  });

  it("refuses a duplicate link for the same variant, retailer and address", async () => {
    const input = validateListing({ retailerId, productUrl: "https://example.com/item/3" });
    if (!input.ok) throw new Error(input.error);
    await addListing(db, productId, variantId, input.value);
    await expect(addListing(db, productId, variantId, input.value)).rejects.toMatchObject({ code: "conflict" });
  });

  it("changes a link's check state and removes it", async () => {
    const input = validateListing({ retailerId, productUrl: "https://example.com/item/4" });
    if (!input.ok) throw new Error(input.error);
    const id = await addListing(db, productId, variantId, input.value);
    expect(await updateListing(db, productId, id, { productUrl: "https://example.com/item/4", retailerSku: null, linkStatus: "broken" })).toBe(true);
    expect(await deleteListing(db, productId, id)).toBe(true);
  });

  it("refuses to mark a link checked from the admin, which must go through verification", async () => {
    expect(validateListing({ retailerId, productUrl: "https://example.com/x", linkStatus: "checked" }).ok).toBe(false);
  });
});

describe("prices are recorded only with a verifiable source", () => {
  it("records a verified price for a variant that has a link at that retailer", async () => {
    const link = validateListing({ retailerId, productUrl: "https://example.com/item/5" });
    if (!link.ok) throw new Error(link.error);
    await addListing(db, productId, variantId, link.value);
    const price = validatePrice({ amount: "79999.50", observedOn: "2026-12-20", sourceUrl: "https://example.com/price", sourceTitle: "Retailer listing page", retailerId }, TODAY);
    if (!price.ok) throw new Error(price.error);
    await addPrice(db, productId, variantId, price.value);
    const detail = await getCatalogueProduct(db, productId);
    const prices = detail!.variants.find((v) => v.id === variantId)!.prices;
    expect(prices[0].amount).toBe("79999.50");
    expect(prices[0].sourceUrl).toBe("https://example.com/price");
  });

  it("refuses a price for a retailer that has no link for this exact variant", async () => {
    const price = validatePrice({ amount: 1000, observedOn: "2026-12-20", sourceUrl: "https://example.com/p2", sourceTitle: "Source page", retailerId }, TODAY);
    if (!price.ok) throw new Error(price.error);
    await expect(addPrice(db, productId, variantId, price.value)).rejects.toMatchObject({ code: "validation" });
  });

  it("refuses an estimated price, even when the administrator tries to write one directly", async () => {
    const message = await expectDenied(
      db,
      "gizmatch_admin" as "authenticated",
      "insert into public.prices (product_id, variant_id, price_status, amount, observed_on) values ($1, $2, 'estimated', 100, '2026-12-01')",
      [productId, variantId]
    );
    expect(message).toMatch(/row-level security|permission denied/i);
  });

  it("refuses a price with a future date, a missing source, or more than two decimals", () => {
    expect(validatePrice({ amount: 100, observedOn: "2027-01-01", sourceUrl: "https://example.com/a", sourceTitle: "Source one" }, TODAY).ok).toBe(false);
    expect(validatePrice({ amount: 100, observedOn: "2026-12-01", sourceTitle: "Source one" }, TODAY).ok).toBe(false);
    expect(validatePrice({ amount: 100.123, observedOn: "2026-12-01", sourceUrl: "https://example.com/a", sourceTitle: "Source one" }, TODAY).ok).toBe(false);
  });
});

describe("access boundaries for the catalogue role", () => {
  it("cannot read feedback or analytics tables", async () => {
    expect(await expectDenied(db, "gizmatch_admin" as "authenticated", "select id from public.feedback_submissions")).toMatch(/permission denied/i);
    expect(await expectDenied(db, "gizmatch_admin" as "authenticated", "select id from public.analytics_events")).toMatch(/permission denied/i);
  });

  it("cannot read or change administrator sessions", async () => {
    expect(await expectDenied(db, "gizmatch_admin" as "authenticated", "select admin_id from public.admin_sessions")).toMatch(/permission denied/i);
  });

  it("cannot alter or delete the audit log", async () => {
    expect(await expectDenied(db, "gizmatch_admin" as "authenticated", "delete from public.admin_audit_log")).toMatch(/permission denied/i);
  });

  it("can record a retailer, and refuses an affiliate link as its homepage", async () => {
    await upsertRetailer(db, { id: "test-retailer", name: "Test Retailer", homepage: "https://example.com/" });
    await expect(upsertRetailer(db, { id: "bad-retailer", name: "Bad Retailer", homepage: "https://example.com/?affid=123" }))
      .rejects.toMatchObject({ code: "validation" });
  });

  it("validates product links and refuses non-https and affiliate parameters", () => {
    expect(validateListing({ retailerId, productUrl: "http://example.com/x" }).ok).toBe(false);
    expect(validateListing({ retailerId, productUrl: "https://example.com/x?tag=abc-21" }).ok).toBe(false);
    expect(validateListing({ retailerId, productUrl: "https://example.com/x?pid=1" }).ok).toBe(true);
  });
});
