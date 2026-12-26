import { NextResponse } from "next/server";
import { currentAdminFromRequest, type AdminContext } from "./admin-guard";
import { sameOrigin } from "./request";
import { CatalogueError } from "./catalogue-admin";

/** Shared guard for catalogue write routes: same origin, then an administrator session. */
export async function guardCatalogueWrite(
  request: Request
): Promise<{ ok: true; admin: AdminContext } | { ok: false; response: NextResponse }> {
  if (!sameOrigin(request)) return { ok: false, response: NextResponse.json({ ok: false }, { status: 403 }) };
  const admin = await currentAdminFromRequest(request);
  if (!admin) return { ok: false, response: NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 }) };
  return { ok: true, admin };
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function badRequest(message: string, status = 422) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Maps catalogue errors to safe responses. Raw database text is never returned to the browser. */
export function catalogueFailure(error: unknown) {
  if (error instanceof CatalogueError) {
    const status =
      error.code === "conflict" ? 409
      : error.code === "not_found" ? 404
      : error.code === "locked" || error.code === "not_allowed" ? 403
      : 422;
    return NextResponse.json({ ok: false, error: error.message }, { status });
  }
  return NextResponse.json({ ok: false, error: "Could not save the change." }, { status: 503 });
}
