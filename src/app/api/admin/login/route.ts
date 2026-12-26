import { NextResponse } from "next/server";
import { getDatabase } from "@/server/db";
import { clientKey, adminCookieName, readJson, sameOrigin } from "@/server/request";
import { loginAdmin, SESSION_HOURS } from "@/server/admin-auth";
import { ADMIN_SESSION_COOKIE_OPTIONS } from "@/server/admin-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 1024;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  const body = (parsed.body ?? {}) as Record<string, unknown>;

  try {
    const db = getDatabase();
    const result = await loginAdmin(
      { db, env: process.env, nowMs: Date.now() },
      { phone: body.phone, code: body.code, clientKey: clientKey(request) }
    );

    if (result.ok) {
      const response = NextResponse.json({ ok: true });
      response.cookies.set(
        adminCookieName(process.env.NODE_ENV === "production"),
        result.token,
        ADMIN_SESSION_COOKIE_OPTIONS(SESSION_HOURS * 60 * 60)
      );
      return response;
    }
    if (result.reason === "rate_limited") {
      return NextResponse.json(
        { ok: false, error: "Too many attempts. Wait before trying again." },
        { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds ?? 900) } }
      );
    }
    if (result.reason === "unavailable") {
      return NextResponse.json({ ok: false, error: "Administrator sign-in is not configured." }, { status: 503 });
    }
    // One generic message for every other refusal, so the response does not reveal the allowlist.
    return NextResponse.json({ ok: false, error: "The phone number or code is incorrect." }, { status: 401 });
  } catch {
    console.error("admin login: unexpected failure");
    return NextResponse.json({ ok: false, error: "Sign-in is unavailable right now." }, { status: 503 });
  }
}
