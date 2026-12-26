import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { FEEDBACK_STATUSES, listFeedback, type FeedbackStatus } from "@/server/feedback-store";
import { FEEDBACK_CATEGORIES, categoryLabel } from "@/lib/feedback";
import { FeedbackCard } from "@/components/admin/FeedbackCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feedback" };

const PAGE_SIZE = 25;
const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export default async function AdminFeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string; page?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const status = (FEEDBACK_STATUSES as readonly string[]).includes(params.status ?? "") ? (params.status as FeedbackStatus) : undefined;
  const category = FEEDBACK_CATEGORIES.some((c) => c.value === params.category) ? params.category : undefined;
  const page = Math.max(1, Math.floor(Number(params.page) || 1));

  const { rows, total } = await listFeedback(admin.db, { status, category, page, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const qs = (overrides: Record<string, string | undefined>) => {
    const merged = { status, category, page: String(page), ...overrides };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/feedback${s ? `?${s}` : ""}`;
  };

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Feedback</h1>
          <p className="mt-1 text-sm text-muted">{total.toLocaleString("en-IN")} matching submissions. Contact details are visible only to signed-in administrators.</p>
        </div>
        <a href="/api/admin/feedback/export" className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-surface-2">
          Export CSV
        </a>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filter feedback">
        <div className="grid gap-1">
          <label htmlFor="f-status" className="text-xs font-semibold">Status</label>
          <select id="f-status" name="status" defaultValue={status ?? ""} className="rounded-lg border border-line bg-page px-2 py-2 text-sm">
            <option value="">All</option>
            {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor="f-category" className="text-xs font-semibold">Category</label>
          <select id="f-category" name="category" defaultValue={category ?? ""} className="rounded-lg border border-line bg-page px-2 py-2 text-sm">
            <option value="">All</option>
            {FEEDBACK_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <button type="submit" className="rounded-full bg-electric px-4 py-2 text-sm font-semibold text-white">Apply</button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">No feedback matches these filters.</p>
      ) : (
        <div className="grid gap-4">
          {rows.map((r) => (
            <FeedbackCard
              key={r.id}
              item={{
                id: r.id,
                fullName: r.full_name,
                phone: r.phone_e164,
                email: r.email,
                category: categoryLabel(r.category),
                message: r.message,
                status: r.status,
                adminNotes: r.admin_notes,
                submittedAt: `${IST.format(new Date(r.created_at))} IST`,
              }}
            />
          ))}
        </div>
      )}

      <nav aria-label="Pages" className="flex items-center justify-between text-sm">
        {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="font-semibold text-electric hover:underline">Previous</Link> : <span />}
        <span className="text-muted">Page {page} of {pages}</span>
        {page < pages ? <Link href={qs({ page: String(page + 1) })} className="font-semibold text-electric hover:underline">Next</Link> : <span />}
      </nav>
    </div>
  );
}
