import { NextResponse } from "next/server";
import { getDatabase } from "@/server/db";
import { clientKey, readJson, sameOrigin } from "@/server/request";
import { consumeRateLimit } from "@/server/rate-limit";
import { insertFeedback } from "@/server/feedback-store";
import { validateFeedback } from "@/lib/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
const LIMIT = 5;
const WINDOW_SECONDS = 60 * 60;

/**
 * Public feedback submission. A success response is sent only after the database has accepted the row.
 * Validation runs on the server; the browser check is a convenience and is never trusted.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) {
    const message = parsed.status === 413 ? "The feedback is too large." : "Please send the feedback form again.";
    return NextResponse.json({ ok: false, error: message }, { status: parsed.status });
  }

  const body = parsed.body as Record<string, unknown> | null;
  // Honeypot: a hidden field that people do not fill in. Filled values are treated as spam.
  if (body && typeof body === "object" && typeof body.website === "string" && body.website !== "") {
    return NextResponse.json({ ok: false, error: "The feedback could not be submitted." }, { status: 400 });
  }

  const validation = validateFeedback(body);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, errors: validation.errors }, { status: 422 });
  }

  try {
    const db = getDatabase();
    const limit = await consumeRateLimit(db, `feedback:${clientKey(request)}`, LIMIT, WINDOW_SECONDS);
    if (!limit.allowed) {
      return NextResponse.json(
        { ok: false, error: "You have sent several messages recently. Please try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }
    await insertFeedback(db, validation.value);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch {
    // Log only the fact of the failure. Never log the submitted contact details.
    console.error("feedback: could not store submission");
    return NextResponse.json(
      { ok: false, error: "We could not save your feedback right now. Please try again in a few minutes." },
      { status: 503 }
    );
  }
}
