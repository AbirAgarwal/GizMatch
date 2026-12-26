import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "../../scripts/catalog/db";
import { base32Decode, totpCode } from "@/server/totp";

// Route handlers receive the in-memory database instead of a live connection.
const shared = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/server/db", () => ({
  getDatabase: () => shared.db,
}));

import * as feedbackRoute from "@/app/api/feedback/route";
import * as analyticsRoute from "@/app/api/analytics/route";
import * as loginRoute from "@/app/api/admin/login/route";
import * as logoutRoute from "@/app/api/admin/logout/route";
import * as adminFeedbackRoute from "@/app/api/admin/feedback/[id]/route";
import * as exportRoute from "@/app/api/admin/feedback/export/route";

const ORIGIN = "https://gizmatch.test";
const TEST_SECRET_B32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const SESSION = "11111111-2222-4333-8444-555555555555";

let db: SqlClient;
const savedEnv = { ...process.env };

beforeAll(() => {
  process.env.ADMIN_PHONE_1 = "+919000000001";
  process.env.ADMIN_PHONE_2 = "+919000000002";
  process.env.ADMIN_TOTP_SECRET_1 = TEST_SECRET_B32;
  process.env.ADMIN_TOTP_SECRET_2 = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
});
afterAll(() => {
  process.env = savedEnv;
});

beforeEach(async () => {
  db = await openMemoryDatabase();
  await prepareSupabaseLikeDatabase(db);
  await migrate(db);
  shared.db = db;
});

function req(path: string, init: { method?: string; body?: unknown; origin?: string | null; headers?: Record<string, string>; raw?: string } = {}): Request {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.body !== undefined || init.raw !== undefined) headers["content-type"] = "application/json";
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "POST",
    headers,
    body: init.raw ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
}

const validFeedback = {
  fullName: "Asha Rao",
  phone: "+91 98765 43210",
  email: "",
  category: "missing_product",
  message: "Please add the Pixel 9a to the catalogue.",
  consent: true,
  website: "",
};

describe("POST /api/feedback", () => {
  it("stores a valid submission and answers 201", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: validFeedback }));
    expect(res.status).toBe(201);
    const { rows } = await db.query<{ phone_e164: string; consent_version: string }>("select phone_e164, consent_version from public.feedback_submissions");
    expect(rows).toEqual([{ phone_e164: "+919876543210", consent_version: "2026-12-26" }]);
  });

  it("refuses a cross-site request with 403 and stores nothing", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: validFeedback, origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect((await db.query("select 1 from public.feedback_submissions")).rows.length).toBe(0);
  });

  it("refuses a request with no origin", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: validFeedback, origin: null }));
    expect(res.status).toBe(403);
  });

  it("returns 422 with field errors for an invalid phone number and stores nothing", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: { ...validFeedback, phone: "+14155552671" } }));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.errors.phone).toBeDefined();
    expect((await db.query("select 1 from public.feedback_submissions")).rows.length).toBe(0);
  });

  it("returns 422 when the consent checkbox is not ticked", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: { ...validFeedback, consent: false } }));
    expect(res.status).toBe(422);
    expect((await res.json()).errors.consent).toBeDefined();
  });

  it("silently refuses a filled honeypot field with 400", async () => {
    const res = await feedbackRoute.POST(req("/api/feedback", { body: { ...validFeedback, website: "http://spam.example" } }));
    expect(res.status).toBe(400);
    expect((await db.query("select 1 from public.feedback_submissions")).rows.length).toBe(0);
  });

  it("refuses non-JSON and oversized bodies", async () => {
    const text = await feedbackRoute.POST(new Request(`${ORIGIN}/api/feedback`, { method: "POST", headers: { origin: ORIGIN, "content-type": "text/plain" }, body: "x" }));
    expect(text.status).toBe(415);
    const big = await feedbackRoute.POST(req("/api/feedback", { raw: JSON.stringify({ ...validFeedback, message: "x".repeat(9000) }) }));
    expect(big.status).toBe(413);
  });

  it("rate-limits repeated submissions from the same client", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await feedbackRoute.POST(req("/api/feedback", { body: { ...validFeedback, message: `Message number ${i} here.` } }));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });
});

describe("POST /api/analytics", () => {
  const event = { sessionId: SESSION, eventType: "product_view", path: "/product/apple-iphone-16", productSlug: "apple-iphone-16", device: "mobile" };

  it("records an accepted event with 204", async () => {
    const res = await analyticsRoute.POST(req("/api/analytics", { body: event }));
    expect(res.status).toBe(204);
    const { rows } = await db.query<{ product_slug: string }>("select product_slug from public.analytics_events");
    expect(rows).toEqual([{ product_slug: "apple-iphone-16" }]);
  });

  it("records nothing when Global Privacy Control or Do Not Track is sent", async () => {
    const gpc = await analyticsRoute.POST(req("/api/analytics", { body: event, headers: { "sec-gpc": "1" } }));
    const dnt = await analyticsRoute.POST(req("/api/analytics", { body: event, headers: { dnt: "1" } }));
    expect(gpc.status).toBe(204);
    expect(dnt.status).toBe(204);
    expect((await db.query("select 1 from public.analytics_events")).rows.length).toBe(0);
  });

  it("rejects an event with a query string in the path", async () => {
    const res = await analyticsRoute.POST(req("/api/analytics", { body: { ...event, path: "/search?q=phone" } }));
    expect(res.status).toBe(422);
  });

  it("refuses a cross-site analytics request", async () => {
    const res = await analyticsRoute.POST(req("/api/analytics", { body: event, origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });
});

describe("administrator sign-in and protected endpoints", () => {
  const phone = "+919000000001";
  const code = () => totpCode(base32Decode(TEST_SECRET_B32), Math.floor(Date.now() / 30000));

  async function signIn(): Promise<string> {
    const res = await loginRoute.POST(req("/api/admin/login", { body: { phone, code: code() } }));
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/gizmatch_admin=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
    return setCookie.split(";")[0];
  }

  it("answers a wrong code with the same generic 401 as an unknown phone number", async () => {
    const wrong = await loginRoute.POST(req("/api/admin/login", { body: { phone, code: "000000" } }));
    const unknown = await loginRoute.POST(req("/api/admin/login", { body: { phone: "+919999999999", code: code() } }));
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("refuses a sign-in attempt from a cross-site origin", async () => {
    const res = await loginRoute.POST(req("/api/admin/login", { body: { phone, code: code() }, origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });

  it("refuses protected endpoints without a session", async () => {
    const id = "11111111-2222-4333-8444-555555555555";
    const patch = await adminFeedbackRoute.PATCH(req(`/api/admin/feedback/${id}`, { method: "PATCH", body: { status: "reviewed" } }), { params: Promise.resolve({ id }) });
    const del = await adminFeedbackRoute.DELETE(req(`/api/admin/feedback/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
    const exp = await exportRoute.GET(req("/api/admin/feedback/export", { method: "GET", origin: null }));
    expect(patch.status).toBe(401);
    expect(del.status).toBe(401);
    expect(exp.status).toBe(401);
  });

  it("refuses a forged or revoked session cookie", async () => {
    const id = "11111111-2222-4333-8444-555555555555";
    const forged = await adminFeedbackRoute.PATCH(
      req(`/api/admin/feedback/${id}`, { method: "PATCH", body: { status: "reviewed" }, headers: { cookie: "gizmatch_admin=forged-token-value-that-is-long-enough" } }),
      { params: Promise.resolve({ id }) }
    );
    expect(forged.status).toBe(401);
  });

  it("lets a signed-in administrator review, annotate and delete feedback, and records each action", async () => {
    await feedbackRoute.POST(req("/api/feedback", { body: validFeedback }));
    const { rows } = await db.query<{ id: string }>("select id from public.feedback_submissions");
    const id = rows[0].id;
    const cookie = await signIn();

    const patch = await adminFeedbackRoute.PATCH(
      req(`/api/admin/feedback/${id}`, { method: "PATCH", body: { status: "reviewed", adminNotes: "Checked the listing." }, headers: { cookie } }),
      { params: Promise.resolve({ id }) }
    );
    expect(patch.status).toBe(200);

    const del = await adminFeedbackRoute.DELETE(req(`/api/admin/feedback/${id}`, { method: "DELETE", headers: { cookie } }), { params: Promise.resolve({ id }) });
    expect(del.status).toBe(200);
    expect((await db.query("select 1 from public.feedback_submissions")).rows.length).toBe(0);

    const audit = await db.query<{ action: string; metadata: unknown }>("select action, metadata from public.admin_audit_log order by id");
    expect(audit.rows.map((r) => r.action)).toEqual(["admin.login", "feedback.update", "feedback.delete"]);
    // Audit metadata records that notes changed, never their text.
    expect(JSON.stringify(audit.rows)).not.toContain("Checked the listing.");
  });

  it("exports feedback as CSV for an administrator and neutralises spreadsheet formulas", async () => {
    await feedbackRoute.POST(req("/api/feedback", { body: { ...validFeedback, fullName: "Asha Rao", message: "=HYPERLINK(\"http://x\") is a formula." } }));
    const cookie = await signIn();
    const res = await exportRoute.GET(req("/api/admin/feedback/export", { method: "GET", origin: null, headers: { cookie } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    const body = await res.text();
    expect(body).toContain("\"'=HYPERLINK");
    expect(body).toContain("+919876543210");
  });

  it("clears the session on logout, so the cookie no longer opens the admin API", async () => {
    const cookie = await signIn();
    const out = await logoutRoute.POST(req("/api/admin/logout", { headers: { cookie } }));
    expect(out.status).toBe(200);
    const id = "11111111-2222-4333-8444-555555555555";
    const after = await adminFeedbackRoute.DELETE(req(`/api/admin/feedback/${id}`, { method: "DELETE", headers: { cookie } }), { params: Promise.resolve({ id }) });
    expect(after.status).toBe(401);
  });
});
