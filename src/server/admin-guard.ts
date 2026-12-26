import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDatabase, type Queryable } from "./db";
import { sessionAdmin, type AdminAuthContext } from "./admin-auth";
import { adminCookieName } from "./request";
import type { AdminIdentity } from "./admin-allowlist";

export interface AdminContext {
  admin: AdminIdentity;
  db: Queryable;
  env: NodeJS.ProcessEnv;
  nowMs: number;
}

function authContext(env: NodeJS.ProcessEnv = process.env): AdminAuthContext {
  return { db: getDatabase(env), env, nowMs: Date.now() };
}

/**
 * Server-side administrator check for Server Components and pages.
 * Returns null when the visitor is not an authenticated, allowlisted administrator.
 */
export async function currentAdmin(): Promise<AdminContext | null> {
  const store = await cookies();
  const token = store.get(adminCookieName(process.env.NODE_ENV === "production"))?.value;
  return resolveAdmin(token);
}

/** For admin pages: returns the administrator or redirects to the sign-in page. */
export async function requireAdmin(): Promise<AdminContext> {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}

/** Server-side administrator check for Route Handlers, which read the same cookie from the request. */
export async function currentAdminFromRequest(request: Request): Promise<AdminContext | null> {
  const token = readCookie(request.headers.get("cookie"), adminCookieName(process.env.NODE_ENV === "production"));
  return resolveAdmin(token);
}

async function resolveAdmin(token: string | undefined): Promise<AdminContext | null> {
  if (!token) return null;
  try {
    const ctx = authContext();
    const admin = await sessionAdmin(ctx, token);
    if (!admin) return null;
    return { admin, db: ctx.db, env: ctx.env, nowMs: ctx.nowMs };
  } catch {
    // A database failure must not grant access. Treat it as signed out.
    return null;
  }
}

export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export const ADMIN_SESSION_COOKIE_OPTIONS = (maxAgeSeconds: number) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: maxAgeSeconds,
});
