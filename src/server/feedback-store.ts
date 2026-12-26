import type { Queryable } from "./db";
import type { FeedbackInput } from "@/lib/feedback";
import { FEEDBACK_CONSENT_VERSION } from "@/lib/feedback";

export const FEEDBACK_STATUSES = ["pending", "reviewed", "resolved"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface FeedbackRow {
  id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  category: string;
  message: string;
  status: FeedbackStatus;
  admin_notes: string;
  consent_version: string;
  created_at: string;
  updated_at: string;
}

/** Stores one submission. Resolves only after the database has accepted the row. */
export async function insertFeedback(db: Queryable, input: FeedbackInput): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.feedback_submissions (full_name, phone_e164, email, category, message, consent_version)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [input.fullName, input.phone, input.email, input.category, input.message, FEEDBACK_CONSENT_VERSION]
  );
  if (!rows[0]?.id) throw new Error("Feedback insert returned no id");
  return rows[0].id;
}

export interface FeedbackQuery {
  status?: FeedbackStatus;
  category?: string;
  page: number; // 1-based
  pageSize: number;
}

export async function listFeedback(db: Queryable, query: FeedbackQuery): Promise<{ rows: FeedbackRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.status) {
    params.push(query.status);
    where.push(`status = $${params.length}`);
  }
  if (query.category) {
    params.push(query.category);
    where.push(`category = $${params.length}`);
  }
  const clause = where.length ? `where ${where.join(" and ")}` : "";
  const countResult = await db.query<{ total: string }>(
    `select count(*)::text as total from public.feedback_submissions ${clause}`,
    params
  );
  params.push(query.pageSize, (query.page - 1) * query.pageSize);
  const { rows } = await db.query<FeedbackRow>(
    `select id, full_name, phone_e164, email, category, message, status, admin_notes, consent_version, created_at, updated_at
     from public.feedback_submissions ${clause}
     order by created_at desc
     limit $${params.length - 1} offset $${params.length}`,
    params
  );
  return { rows, total: Number(countResult.rows[0]?.total ?? 0) };
}

export async function updateFeedback(
  db: Queryable,
  id: string,
  changes: { status?: FeedbackStatus; adminNotes?: string }
): Promise<FeedbackRow | null> {
  const { rows } = await db.query<FeedbackRow>(
    `update public.feedback_submissions set
       status = coalesce($2, status),
       admin_notes = coalesce($3, admin_notes),
       updated_at = now()
     where id = $1
     returning id, full_name, phone_e164, email, category, message, status, admin_notes, consent_version, created_at, updated_at`,
    [id, changes.status ?? null, changes.adminNotes ?? null]
  );
  return rows[0] ?? null;
}

/** Permanently deletes a submission. Used for inappropriate content or a deletion request. */
export async function deleteFeedback(db: Queryable, id: string): Promise<boolean> {
  const { rows } = await db.query<{ id: string }>("delete from public.feedback_submissions where id = $1 returning id", [id]);
  return rows.length > 0;
}
