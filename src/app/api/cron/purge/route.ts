import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDatabase } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Constant-time comparison of two strings. */
function matches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduled retention purge. Vercel Cron calls this route with `Authorization: Bearer <CRON_SECRET>`.
 * Requests without the secret are refused, and the route is unavailable until CRON_SECRET is set.
 * What is deleted is defined in the database by public.purge_expired_records().
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return new NextResponse(null, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  if (!matches(header, `Bearer ${secret}`)) return new NextResponse(null, { status: 401 });
  try {
    await getDatabase().query("select public.purge_expired_records()");
    return NextResponse.json({ ok: true });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
