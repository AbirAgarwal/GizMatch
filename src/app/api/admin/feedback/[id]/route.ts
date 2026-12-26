import { NextResponse } from "next/server";
import { currentAdminFromRequest } from "@/server/admin-guard";
import { readJson, sameOrigin } from "@/server/request";
import { deleteFeedback, FEEDBACK_STATUSES, updateFeedback, type FeedbackStatus } from "@/server/feedback-store";
import { recordAudit } from "@/server/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 8 * 1024;

type Ctx = { params: Promise<{ id: string }> };

/** Updates status or internal notes. Notes are stored but never written to the audit log. */
export async function PATCH(request: Request, { params }: Ctx) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const admin = await currentAdminFromRequest(request);
  if (!admin) return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  const body = (parsed.body ?? {}) as Record<string, unknown>;

  const changes: { status?: FeedbackStatus; adminNotes?: string } = {};
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !(FEEDBACK_STATUSES as readonly string[]).includes(body.status)) {
      return NextResponse.json({ ok: false, error: "Unknown status." }, { status: 422 });
    }
    changes.status = body.status as FeedbackStatus;
  }
  if (body.adminNotes !== undefined) {
    if (typeof body.adminNotes !== "string" || body.adminNotes.length > 5000) {
      return NextResponse.json({ ok: false, error: "Notes must be 5000 characters or fewer." }, { status: 422 });
    }
    changes.adminNotes = body.adminNotes;
  }
  if (Object.keys(changes).length === 0) return NextResponse.json({ ok: false, error: "Nothing to change." }, { status: 422 });

  try {
    const row = await updateFeedback(admin.db, id, changes);
    if (!row) return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
    await recordAudit(admin.db, admin.admin.id, "feedback.update", id, {
      status: changes.status ?? null,
      notesChanged: changes.adminNotes !== undefined,
    });
    return NextResponse.json({ ok: true, status: row.status });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not save the change." }, { status: 503 });
  }
}

/** Permanently deletes a submission, for example inappropriate content or a deletion request. */
export async function DELETE(request: Request, { params }: Ctx) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const admin = await currentAdminFromRequest(request);
  if (!admin) return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });

  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });

  try {
    const removed = await deleteFeedback(admin.db, id);
    if (!removed) return NextResponse.json({ ok: false, error: "Not found." }, { status: 404 });
    await recordAudit(admin.db, admin.admin.id, "feedback.delete", id, {});
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not delete the submission." }, { status: 503 });
  }
}
