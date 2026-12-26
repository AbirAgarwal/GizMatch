import { createHash, randomBytes } from "node:crypto";
import type { Queryable } from "./db";
import { consumeRateLimit, clearRateLimit } from "./rate-limit";
import { adminById, findAdminByPhone, type AdminIdentity } from "./admin-allowlist";
import { base32Decode, matchTotp } from "./totp";

export const SESSION_HOURS = 8;
const IDENTITY_FAILURE_LIMIT = 5; // attempts per administrator per window
const IDENTITY_WINDOW_SECONDS = 15 * 60;
const IP_ATTEMPT_LIMIT = 30; // attempts per client per window, across all administrators
const IP_WINDOW_SECONDS = 15 * 60;

export interface AdminAuthContext {
  db: Queryable;
  env: NodeJS.ProcessEnv;
  nowMs: number;
}

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; adminId: string }
  | { ok: false; reason: "invalid" | "rate_limited" | "unavailable"; retryAfterSeconds?: number };

/** Hash of a session token. Only the hash is stored, so a database read cannot reveal a usable session. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Signs an administrator in with the phone number and the current TOTP code.
 * Every refusal returns the same "invalid" result, so the response does not reveal whether a
 * phone number is on the allowlist.
 */
export async function loginAdmin(
  ctx: AdminAuthContext,
  input: { phone: unknown; code: unknown; clientKey: string }
): Promise<LoginResult> {
  const { db, env, nowMs } = ctx;

  const ipLimit = await consumeRateLimit(db, `admin-login-ip:${input.clientKey}`, IP_ATTEMPT_LIMIT, IP_WINDOW_SECONDS);
  if (!ipLimit.allowed) return { ok: false, reason: "rate_limited", retryAfterSeconds: ipLimit.retryAfterSeconds };

  const code = typeof input.code === "string" ? input.code.replace(/\s/g, "") : "";
  const admin = findAdminByPhone(input.phone, env);

  if (!admin) {
    // Spend the same work as a real check, so timing does not reveal allowlist membership.
    matchTotp(Buffer.alloc(20), code, nowMs);
    return { ok: false, reason: "invalid" };
  }

  const identityLimit = await consumeRateLimit(
    db,
    `admin-login:${admin.id}`,
    IDENTITY_FAILURE_LIMIT,
    IDENTITY_WINDOW_SECONDS
  );
  if (!identityLimit.allowed) {
    return { ok: false, reason: "rate_limited", retryAfterSeconds: identityLimit.retryAfterSeconds };
  }

  const secretText = env[admin.totpSecretEnv];
  if (!secretText || secretText.trim() === "") return { ok: false, reason: "unavailable" };

  let secret: Buffer;
  try {
    secret = base32Decode(secretText);
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  const step = matchTotp(secret, code, nowMs);
  if (step === null) return { ok: false, reason: "invalid" };

  // A code is accepted once. The step must be newer than the last accepted step for this administrator.
  const { rows } = await db.query<{ last_step: string }>(
    `insert into public.admin_totp_steps as s (admin_id, last_step) values ($1, $2)
     on conflict (admin_id) do update set last_step = excluded.last_step
     where s.last_step < excluded.last_step
     returning last_step`,
    [admin.id, step]
  );
  if (rows.length === 0) return { ok: false, reason: "invalid" };

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(nowMs + SESSION_HOURS * 60 * 60 * 1000);
  await db.query(
    "insert into public.admin_sessions (token_hash, admin_id, expires_at) values ($1, $2, $3)",
    [hashSessionToken(token), admin.id, expiresAt.toISOString()]
  );
  await clearRateLimit(db, `admin-login:${admin.id}`);
  await recordAudit(db, admin.id, "admin.login", null, {});
  return { ok: true, token, expiresAt, adminId: admin.id };
}

/** Returns the administrator for a valid, unexpired, unrevoked session, or null. */
export async function sessionAdmin(ctx: AdminAuthContext, token: string | undefined): Promise<AdminIdentity | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const { rows } = await ctx.db.query<{ admin_id: string }>(
    `select admin_id from public.admin_sessions
     where token_hash = $1 and revoked_at is null and expires_at > $2`,
    [hashSessionToken(token), new Date(ctx.nowMs).toISOString()]
  );
  const adminId = rows[0]?.admin_id;
  if (!adminId) return null;
  // Re-check the allowlist on every request, so removing a number from the environment ends access at once.
  return adminById(adminId, ctx.env) ?? null;
}

export async function revokeSession(db: Queryable, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.query(
    "update public.admin_sessions set revoked_at = now() where token_hash = $1 and revoked_at is null",
    [hashSessionToken(token)]
  );
}

/** Appends an administrative action. Callers must never place contact details or secrets in metadata. */
export async function recordAudit(
  db: Queryable,
  adminId: string,
  action: string,
  target: string | null,
  metadata: Record<string, string | number | boolean | null>
): Promise<void> {
  await db.query(
    "insert into public.admin_audit_log (admin_id, action, target, metadata) values ($1, $2, $3, $4::jsonb)",
    [adminId, action, target, JSON.stringify(metadata)]
  );
}
