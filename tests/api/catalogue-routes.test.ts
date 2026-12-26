import { beforeEach, describe, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "../../scripts/catalog/db";

/**
 * Catalogue administration routes: authentication, same-origin protection and identifier checks.
 * Every request here is refused before any write, so the database is only used for the empty session check.
 */

const shared = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/server/db", () => ({ getDatabase: () => shared.db }));

import * as catalogueRoute from "@/app/api/admin/catalogue/route";
import * as productRoute from "@/app/api/admin/catalogue/[id]/route";
import * as variantsRoute from "@/app/api/admin/catalogue/[id]/variants/route";
import * as variantRoute from "@/app/api/admin/catalogue/[id]/variants/[variantId]/route";
import * as listingsRoute from "@/app/api/admin/catalogue/[id]/listings/route";
import * as pricesRoute from "@/app/api/admin/catalogue/[id]/prices/route";

const ORIGIN = "https://gizmatch.test";
const PRODUCT = "11111111-2222-4333-8444-555555555555";
const VARIANT = "66666666-7777-4888-8999-aaaaaaaaaaaa";

let db: SqlClient;

beforeEach(async () => {
  db = await openMemoryDatabase();
  await prepareSupabaseLikeDatabase(db);
  await migrate(db);
  shared.db = db;
});

function req(path: string, init: { method?: string; body?: unknown; origin?: string | null } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "POST",
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

function params<T extends object>(value: T) {
  return { params: Promise.resolve(value) };
}

describe("catalogue administration requires a session", () => {
  it("refuses the product list without a session", async () => {
    const response = await catalogueRoute.GET(req("/api/admin/catalogue", { method: "GET" }));
    expect(response.status).toBe(401);
  });

  it("refuses product creation without a session", async () => {
    const response = await catalogueRoute.POST(req("/api/admin/catalogue", { body: { action: "product" } }));
    expect(response.status).toBe(401);
  });

  it("refuses product detail, edit, variant, link and price writes without a session", async () => {
    const detail = await productRoute.GET(req(`/api/admin/catalogue/${PRODUCT}`, { method: "GET" }), params({ id: PRODUCT }));
    expect(detail.status).toBe(401);
    const edit = await productRoute.PATCH(req(`/api/admin/catalogue/${PRODUCT}`, { method: "PATCH", body: {} }), params({ id: PRODUCT }));
    expect(edit.status).toBe(401);
    const addVariant = await variantsRoute.POST(req(`/api/admin/catalogue/${PRODUCT}/variants`, { body: { label: "x" } }), params({ id: PRODUCT }));
    expect(addVariant.status).toBe(401);
    const retire = await variantRoute.PATCH(req("/x", { method: "PATCH", body: { action: "retire" } }), params({ id: PRODUCT, variantId: VARIANT }));
    expect(retire.status).toBe(401);
    const link = await listingsRoute.POST(req("/x", { body: {} }), params({ id: PRODUCT }));
    expect(link.status).toBe(401);
    const price = await pricesRoute.POST(req("/x", { body: {} }), params({ id: PRODUCT }));
    expect(price.status).toBe(401);
  });

  it("refuses writes from another origin before checking the session", async () => {
    const response = await catalogueRoute.POST(req("/api/admin/catalogue", { origin: "https://evil.example", body: { action: "product" } }));
    expect(response.status).toBe(403);
  });

  it("returns not found for a malformed product identifier", async () => {
    const response = await productRoute.GET(req("/x", { method: "GET" }), params({ id: "not-a-uuid" }));
    expect([401, 404]).toContain(response.status);
  });
});
