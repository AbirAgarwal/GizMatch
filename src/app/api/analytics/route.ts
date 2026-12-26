import { NextResponse } from "next/server";
import { getDatabase } from "@/server/db";
import { clientKey, readJson, sameOrigin, visitorKey } from "@/server/request";
import { consumeRateLimit } from "@/server/rate-limit";
import { recordAnalyticsEvent } from "@/server/analytics-store";
import { validateAnalyticsEvent } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 1024;
const LIMIT = 240;
const WINDOW_SECONDS = 10 * 60;

/**
 * Anonymous page analytics. Visitors who send Global Privacy Control or Do Not Track are not recorded.
 * No IP address, user agent or account identifier is stored.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403 });
  // Honour opt-out signals on the server as well as in the browser.
  if (request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") {
    return new NextResponse(null, { status: 204 });
  }

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return new NextResponse(null, { status: parsed.status === 413 ? 413 : 400 });

  const event = validateAnalyticsEvent(parsed.body);
  if (!event) return new NextResponse(null, { status: 422 });

  try {
    const db = getDatabase();
    const limit = await consumeRateLimit(db, `analytics:${clientKey(request)}`, LIMIT, WINDOW_SECONDS);
    if (!limit.allowed) return new NextResponse(null, { status: 429 });
    const hash = event.visitorId ? visitorKey(event.visitorId) : null;
    await recordAnalyticsEvent(db, event, hash);
    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
