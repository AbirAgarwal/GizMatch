import { currentAdminFromRequest } from "@/server/admin-guard";
import { recordAudit } from "@/server/admin-auth";
import { csvCell } from "@/server/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Columns in the export: [CSV header, database column]. */
const COLUMNS: [string, string][] = [
  ["id", "id"],
  ["created_at", "created_at"],
  ["full_name", "full_name"],
  ["phone", "phone_e164"],
  ["email", "email"],
  ["category", "category"],
  ["status", "status"],
  ["message", "message"],
  ["admin_notes", "admin_notes"],
];

/** Administrator-only CSV export of feedback. Each export is recorded in the audit log. */
export async function GET(request: Request) {
  const admin = await currentAdminFromRequest(request);
  if (!admin) return new Response("Sign in required.", { status: 401 });

  const columns = COLUMNS.map(([, column]) => column).join(", ");
  const { rows } = await admin.db.query<Record<string, unknown>>(
    `select ${columns} from public.feedback_submissions order by created_at desc limit 5000`
  );

  const lines = [COLUMNS.map(([header]) => header).join(",")];
  for (const row of rows) {
    lines.push(COLUMNS.map(([, column]) => csvCell(row[column])).join(","));
  }
  await recordAudit(admin.db, admin.admin.id, "feedback.export", null, { rows: rows.length });

  return new Response(`${lines.join("\r\n")}\r\n`, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="gizmatch-feedback-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
