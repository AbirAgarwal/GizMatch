import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "../../scripts/catalog/db";
import { expectDenied } from "./harness";
import { loginAdmin, sessionAdmin, revokeSession, hashSessionToken, type AdminAuthContext } from "@/server/admin-auth";
import { base32Decode, totpCode } from "@/server/totp";
import { insertFeedback, listFeedback, updateFeedback, deleteFeedback } from "@/server/feedback-store";
import { recordAnalyticsEvent, analyticsReport } from "@/server/analytics-store";
import { resolveRange, type DateRange } from "@/lib/date-range";
import { consumeRateLimit } from "@/server/rate-limit";
import { validateFeedback } from "@/lib/feedback";
import { validateAnalyticsEvent } from "@/lib/analytics";

// Base32 for the RFC 6238 test secret. Used only in tests, never in production.
const TEST_SECRET_B32 = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const TEST_ENV = {
  ADMIN_PHONE_1: "+919000000001",
  ADMIN_PHONE_2: "+919000000002",
  ADMIN_TOTP_SECRET_1: TEST_SECRET_B32,
  ADMIN_TOTP_SECRET_2: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
} as unknown as NodeJS.ProcessEnv;
const PHONE_1 = "+919000000001"; // test-only placeholder, set through ADMIN_PHONE_1
const SESSION = "11111111-2222-4333-8444-555555555555";
const VISITOR = "66666666-7777-4888-8999-aaaaaaaaaaaa";

let db: SqlClient;

beforeEach(async () => {
  db = await openMemoryDatabase();
  await prepareSupabaseLikeDatabase(db);
  await migrate(db);
});

afterEach(async () => {
  await db.close();
});

function ctx(nowMs = Date.now()): AdminAuthContext {
  return { db, env: TEST_ENV, nowMs };
}

/** The code the authenticator would show at `nowMs`, shifted by `offsetSteps` 30-second steps. */
function currentCode(secretB32: string, nowMs: number, offsetSteps = 0): string {
  return totpCode(base32Decode(secretB32), Math.floor(nowMs / 30000) + offsetSteps);
}

const codeFor = currentCode;

describe("database privacy controls", () => {
  it("denies the public API roles any access to feedback and analytics", async () => {
    await expectDenied(db, "anon", "select * from public.feedback_submissions");
    await expectDenied(db, "authenticated", "select * from public.feedback_submissions");
    await expectDenied(db, "anon", "select * from public.analytics_events");
    await expectDenied(db, "anon", "select * from public.admin_sessions");
    await expectDenied(db, "authenticated", "select * from public.admin_audit_log");
  });

  it("refuses to store an Indian number that the database check does not accept", async () => {
    await expect(
      db.query(
        `insert into public.feedback_submissions (full_name, phone_e164, category, message, consent_version)
         values ('Asha', '+14155552671', 'general', 'A valid message here.', 'v')`
      )
    ).rejects.toThrow();
  });

  it("makes the audit log append-only", async () => {
    await db.query("insert into public.admin_audit_log (admin_id, action) values ('admin-1', 'test')");
    await expect(db.query("update public.admin_audit_log set action = 'changed'")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from public.admin_audit_log")).rejects.toThrow(/append-only/);
  });
});

describe("feedback storage", () => {
  it("stores a valid submission and lists it for administrators", async () => {
    const parsed = validateFeedback({
      fullName: "Asha Rao",
      phone: "+919876543210",
      email: "asha@example.com",
      category: "comparison",
      message: "The comparison table should show battery capacity.",
      consent: true,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const id = await insertFeedback({ query: db.query.bind(db) }, parsed.value);
    const { rows, total } = await listFeedback({ query: db.query.bind(db) }, { page: 1, pageSize: 25 });
    expect(total).toBe(1);
    expect(rows[0].id).toBe(id);
    expect(rows[0].status).toBe("pending");
    expect(rows[0].phone_e164).toBe("+919876543210");
  });

  it("updates status and notes, and deletes a submission", async () => {
    const q = { query: db.query.bind(db) };
    const id = await insertFeedback(q, {
      fullName: "Ravi",
      phone: "+919876543210",
      email: null,
      category: "general",
      message: "Please check the Galaxy listing.",
      consent: true,
    });
    const updated = await updateFeedback(q, id, { status: "reviewed", adminNotes: "Checked on 2026-12-26." });
    expect(updated?.status).toBe("reviewed");
    expect(updated?.admin_notes).toBe("Checked on 2026-12-26.");
    expect(await deleteFeedback(q, id)).toBe(true);
    expect(await deleteFeedback(q, id)).toBe(false);
  });
});

function rangeWeek(): DateRange {
  const r = resolveRange({ range: "week" }, Date.now());
  if ("error" in r) throw new Error(r.error);
  return r;
}

describe("analytics storage", () => {
  it("records only accepted events and reports them", async () => {
    const q = { query: db.query.bind(db) };
    const make = (input: Record<string, unknown>) => validateAnalyticsEvent({ sessionId: SESSION, visitorId: VISITOR, ...input });
    const product = make({ eventType: "product_view", path: "/product/x", productSlug: "x" });
    const category = make({ eventType: "category_view", path: "/laptops", categorySlug: "laptops" });
    const search = make({ eventType: "search", path: "/search", searchQuery: "zen book", resultCount: 0 });
    const compare = make({ eventType: "compare_add", path: "/compare", productSlug: "x" });
    const click = make({ eventType: "retailer_click", path: "/product/x", productSlug: "x", retailerSlug: "flipkart" });
    for (const e of [product, category, search, compare, click]) expect(e).not.toBeNull();
    await recordAnalyticsEvent(q, product!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await recordAnalyticsEvent(q, product!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await recordAnalyticsEvent(q, category!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await recordAnalyticsEvent(q, search!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await recordAnalyticsEvent(q, compare!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    await recordAnalyticsEvent(q, click!, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    const report = await analyticsReport(q, rangeWeek());
    expect(report.pageViews).toBe(3);
    expect(report.productViews).toBe(2);
    expect(report.sessions).toBe(1);
    expect(report.uniqueVisitors).toBe(1);
    expect(report.zeroResultSearches).toBe(1);
    expect(report.comparisons).toBe(1);
    expect(report.retailerClicks).toBe(1);
    expect(report.topProducts).toEqual([{ label: "x", count: 2 }]);
    expect(report.topCategories).toEqual([{ label: "laptops", count: 1 }]);
    expect(report.topSearches).toEqual([]);
    expect(report.topRetailers).toEqual([{ label: "flipkart", count: 1 }]);
  });

  it("counts returning visitors only when an earlier event exists", async () => {
    const q = { query: db.query.bind(db) };
    await q.query(
      "insert into public.analytics_events (session_id, visitor_hash, event_type, path, occurred_at) values ($1, 'ooooooooooooooooooooooooooooooooooooooooooo', 'page_view', '/', now() - interval '40 days')",
      [SESSION]
    );
    await q.query("insert into public.analytics_events (session_id, visitor_hash, event_type, path) values ($1, 'ooooooooooooooooooooooooooooooooooooooooooo', 'page_view', '/')", [SESSION]);
    await q.query("insert into public.analytics_events (session_id, visitor_hash, event_type, path) values ($1, 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'page_view', '/')", [SESSION]);
    const report = await analyticsReport(q, rangeWeek());
    expect(report.uniqueVisitors).toBe(2);
    expect(report.returningVisitors).toBe(1);
  });
});

describe("rate limiting", () => {
  it("refuses hits above the limit within the window", async () => {
    const q = { query: db.query.bind(db) };
    expect((await consumeRateLimit(q, "b", 2, 600)).allowed).toBe(true);
    expect((await consumeRateLimit(q, "b", 2, 600)).allowed).toBe(true);
    const third = await consumeRateLimit(q, "b", 2, 600);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("administrator sign-in", () => {
  it("signs in an allowlisted administrator with the current TOTP code", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: "9000000001", code: codeFor(TEST_SECRET_B32, now), clientKey: "k1" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const admin = await sessionAdmin(ctx(now), result.token);
    expect(admin?.id).toBe("admin-1");
  });

  it("stores only a hash of the session token", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now), clientKey: "k2" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { rows } = await db.query<{ token_hash: string }>("select token_hash from public.admin_sessions");
    expect(rows.map((r) => r.token_hash)).toEqual([hashSessionToken(result.token)]);
    expect(rows[0].token_hash).not.toContain(result.token);
  });

  it("refuses a phone number that is not on the allowlist, with the generic response", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: "+919999999999", code: currentCode(TEST_SECRET_B32, now), clientKey: "k3" });
    expect(result).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses an expired code", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now, -10), clientKey: "k4" });
    expect(result).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a code that was already used", async () => {
    const now = Date.now();
    const code = currentCode(TEST_SECRET_B32, now);
    expect((await loginAdmin(ctx(now), { phone: PHONE_1, code, clientKey: "k5" })).ok).toBe(true);
    expect(await loginAdmin(ctx(now), { phone: PHONE_1, code, clientKey: "k5" })).toEqual({ ok: false, reason: "invalid" });
  });

  it("locks an administrator after five failed attempts, even with the right code afterwards", async () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++) {
      expect(await loginAdmin(ctx(now), { phone: PHONE_1, code: "000000", clientKey: "k6" })).toEqual({
        ok: false,
        reason: "invalid",
      });
    }
    const locked = await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now, 6), clientKey: "k6" });
    expect(locked.ok).toBe(false);
    expect(locked.ok === false && locked.reason).toBe("rate_limited");
  });

  it("reports sign-in as unavailable when an administrator secret is missing", async () => {
    const now = Date.now();
    const noSecret = { db, env: { ADMIN_PHONE_1: PHONE_1 } as unknown as NodeJS.ProcessEnv, nowMs: now };
    const result = await loginAdmin(noSecret, { phone: PHONE_1, code: "123456", clientKey: "k7" });
    expect(result).toEqual({ ok: false, reason: "unavailable" });
  });

  it("never signs in with a fixed development code", async () => {
    const now = Date.now();
    for (const code of ["1519", "001519"]) {
      const result = await loginAdmin(ctx(now), { phone: PHONE_1, code, clientKey: "k8" });
      expect(result.ok).toBe(false);
    }
  });

  it("ends a session on logout and refuses it afterwards", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now), clientKey: "k9" });
    if (!result.ok) throw new Error("expected sign-in to succeed");
    expect(await sessionAdmin(ctx(now), result.token)).not.toBeNull();
    await revokeSession({ query: db.query.bind(db) }, result.token);
    expect(await sessionAdmin(ctx(now), result.token)).toBeNull();
  });

  it("refuses a session after it expires", async () => {
    const now = Date.now();
    const result = await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now), clientKey: "k10" });
    if (!result.ok) throw new Error("expected sign-in to succeed");
    const eightHoursAndAMinute = now + (8 * 60 + 1) * 60 * 1000;
    expect(await sessionAdmin(ctx(eightHoursAndAMinute), result.token)).toBeNull();
  });

  it("refuses an unknown session token", async () => {
    expect(await sessionAdmin(ctx(), "x".repeat(43))).toBeNull();
    expect(await sessionAdmin(ctx(), "short")).toBeNull();
    expect(await sessionAdmin(ctx(), undefined)).toBeNull();
  });

  it("writes an audit entry for each sign-in", async () => {
    const now = Date.now();
    await loginAdmin(ctx(now), { phone: PHONE_1, code: currentCode(TEST_SECRET_B32, now), clientKey: "k11" });
    const { rows } = await db.query<{ action: string; admin_id: string }>("select action, admin_id from public.admin_audit_log");
    expect(rows).toEqual([{ action: "admin.login", admin_id: "admin-1" }]);
  });

  it("is not reachable by the public API role", async () => {
    const message = await expectDenied(db, "anon", "select token_hash from public.admin_sessions");
    expect(message).toMatch(/permission denied/i);
  });
});
