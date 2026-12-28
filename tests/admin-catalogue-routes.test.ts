import { describe, expect, it } from "vitest";
import { PUT as putSpecs } from "@/app/api/admin/catalogue/[id]/specs/route";
import { POST as duplicate } from "@/app/api/admin/catalogue/[id]/duplicate/route";
import { PATCH as patchProduct } from "@/app/api/admin/catalogue/[id]/route";
import { POST as addSource } from "@/app/api/admin/catalogue/[id]/sources/route";
import { PATCH as patchSource, DELETE as deleteSource } from "@/app/api/admin/catalogue/[id]/sources/[position]/route";
import { POST as imageProposal } from "@/app/api/admin/catalogue/[id]/image-proposals/route";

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

describe("unauthenticated and cross-origin source writes", () => {
  const srcCtx = { params: Promise.resolve({ id: ID, position: "0" }) };
  const body = { url: "https://www.gsmarena.com/x.php", title: "GSMArena page", sourceType: "independent_publication", fields: ["battery_mah"], checkedOn: "2026-12-01" };

  it("refuses adding a source with no session", async () => {
    expect((await addSource(req("POST", body, { origin: SITE }), ctx)).status).toBe(401);
  });
  it("refuses changing a source with no session", async () => {
    expect((await patchSource(req("PATCH", { fields: ["battery_mah"], checkedOn: "2026-12-01" }, { origin: SITE }), srcCtx)).status).toBe(401);
  });
  it("refuses removing a source with no session", async () => {
    expect((await deleteSource(req("DELETE", undefined, { origin: SITE }), srcCtx)).status).toBe(401);
  });
  it("refuses a source write from another origin", async () => {
    expect((await addSource(req("POST", body, { origin: "https://evil.example" }), ctx)).status).toBe(403);
    expect((await deleteSource(req("DELETE", undefined, { origin: "https://evil.example" }), srcCtx)).status).toBe(403);
  });
});

describe("image proposal route", () => {
  const add = { kind: "add", imageUrl: "https://upload.wikimedia.org/a/b.jpg", sourceUrl: "https://commons.wikimedia.org/wiki/File:B.jpg", creator: "A Creator", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: "B by A Creator, CC0", alt: "A phone photo", verifiedOn: "2026-12-27", evidenceNote: "Shown on the Commons page" };

  it("refuses a proposal with no session", async () => {
    expect((await imageProposal(req("POST", add, { origin: SITE }), ctx)).status).toBe(401);
  });

  it("refuses a proposal from another origin", async () => {
    expect((await imageProposal(req("POST", add, { origin: "https://evil.example" }), ctx)).status).toBe(403);
  });

  it("refuses a proposal with no origin header", async () => {
    expect((await imageProposal(req("POST", add), ctx)).status).toBe(403);
  });
});
