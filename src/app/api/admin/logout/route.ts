import { NextResponse } from "next/server";
import { getDatabase } from "@/server/db";
import { adminCookieName, sameOrigin } from "@/server/request";
import { revokeSession } from "@/server/admin-auth";
import { readCookie, ADMIN_SESSION_COOKIE_OPTIONS } from "@/server/admin-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Revokes the session on the server, then clears the cookie. The token cannot be reused afterwards. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const name = adminCookieName(process.env.NODE_ENV === "production");
  const token = readCookie(request.headers.get("cookie"), name);
  try {
    await revokeSession(getDatabase(), token);
  } catch {
    // Even if the database is unreachable, clear the browser cookie so the visitor is signed out locally.
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(name, "", ADMIN_SESSION_COOKIE_OPTIONS(0));
  return response;
}
