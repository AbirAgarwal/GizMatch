import { describe, expect, it } from "vitest";
import { PUT as putSpecs } from "@/app/api/admin/catalogue/[id]/specs/route";
import { POST as duplicate } from "@/app/api/admin/catalogue/[id]/duplicate/route";
import { PATCH as patchProduct } from "@/app/api/admin/catalogue/[id]/route";

/**
 * Server-side authorisation for the product write routes. These run without a session cookie, so they must be refused
 * before any database work happens. A cross-origin request is refused even when it carries a cookie.
 */
const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { params: Promise.resolve({ id: ID }) };
const SITE = "https://gizmatch.example";

function req(method: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${SITE}/api/admin/catalogue/${ID}/x`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("unauthenticated and cross-origin requests to product writes", () => {
  it("refuses a spec write with no session", async () => {
    const r = await putSpecs(req("PUT", { battery_mah: 5000 }, { origin: SITE }), ctx);
    expect(r.status).toBe(401);
  });

  it("refuses a duplicate with no session", async () => {
    const r = await duplicate(req("POST", { slug: "copy-x", name: "Copy", model: "C1" }, { origin: SITE }), ctx);
    expect(r.status).toBe(401);
  });

  it("refuses a product update with no session", async () => {
    const r = await patchProduct(req("PATCH", { publicationStatus: "published" }, { origin: SITE }), ctx);
    expect(r.status).toBe(401);
  });

  it("refuses a write from another origin, even before checking the session", async () => {
    const r = await putSpecs(req("PUT", { battery_mah: 5000 }, { origin: "https://evil.example" }), ctx);
    expect(r.status).toBe(403);
  });

  it("refuses a write with no origin header", async () => {
    const r = await duplicate(req("POST", { slug: "copy-x", name: "Copy", model: "C1" }), ctx);
    expect(r.status).toBe(403);
  });
});
