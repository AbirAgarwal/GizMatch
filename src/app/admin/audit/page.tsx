import { requireAdmin } from "@/server/admin-guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" });

export default async function AuditPage() {
  const admin = await requireAdmin();
  const { rows } = await admin.db.query<{ occurred_at: string; admin_id: string; action: string; target: string | null }>(
    "select occurred_at, admin_id, action, target from public.admin_audit_log order by id desc limit 200"
  );
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-muted">The 200 most recent administrative actions. Entries are append-only and cannot be edited or deleted from the application.</p>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">No administrative actions recorded yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Administrative actions, newest first</caption>
            <thead className="bg-surface text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">When (IST)</th>
                <th scope="col" className="px-4 py-2 font-semibold">Administrator</th>
                <th scope="col" className="px-4 py-2 font-semibold">Action</th>
                <th scope="col" className="px-4 py-2 font-semibold">Record</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="px-4 py-2 whitespace-nowrap">{IST.format(new Date(r.occurred_at))}</td>
                  <td className="px-4 py-2">{r.admin_id}</td>
                  <td className="px-4 py-2">{r.action}</td>
                  <td className="px-4 py-2 break-all">{r.target ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
