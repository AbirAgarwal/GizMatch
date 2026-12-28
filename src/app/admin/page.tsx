import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { analyticsReport } from "@/server/analytics-store";
import { FEEDBACK_STATUSES } from "@/server/feedback-store";
import { getProducts, getCategories } from "@/lib/data";
import { resolveRange } from "@/lib/date-range";
import { Stat } from "@/components/admin/AnalyticsWidgets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

export default async function AdminDashboard() {
  const admin = await requireAdmin();
  const range = resolveRange({ range: "week" }, Date.now());
  if ("error" in range) throw new Error(range.error);

  const [statusRows, report] = await Promise.all([
    admin.db.query<{ status: string; n: string }>(
      "select status, count(*)::text as n from public.feedback_submissions group by status"
    ),
    analyticsReport(admin.db, range),
  ]);
  const byStatus = Object.fromEntries(statusRows.rows.map((r) => [r.status, Number(r.n)]));
  const feedbackTotal = FEEDBACK_STATUSES.reduce((sum, s) => sum + (byStatus[s] ?? 0), 0);

  return (
    <div className="grid gap-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted">Figures come only from recorded data. Times are shown in India Standard Time.</p>
      </header>

      <section aria-labelledby="catalogue-h" className="grid gap-4">
        <h2 id="catalogue-h" className="text-lg font-bold">Catalogue</h2>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Products in the published snapshot" value={getProducts().length} />
          <Stat label="Categories" value={getCategories().length} />
        </dl>
      </section>

      <section aria-labelledby="feedback-h" className="grid gap-4">
        <div className="flex items-baseline justify-between">
          <h2 id="feedback-h" className="text-lg font-bold">Feedback</h2>
          <Link href="/admin/feedback" className="text-sm font-semibold text-electric hover:underline">Manage feedback</Link>
        </div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Total" value={feedbackTotal} />
          <Stat label="Pending" value={byStatus.pending ?? 0} />
          <Stat label="Reviewed" value={byStatus.reviewed ?? 0} />
          <Stat label="Resolved" value={byStatus.resolved ?? 0} />
        </dl>
      </section>

      <section aria-labelledby="activity-h" className="grid gap-4">
        <div className="flex items-baseline justify-between">
          <h2 id="activity-h" className="text-lg font-bold">Website activity, last 7 days</h2>
          <Link href="/admin/analytics" className="text-sm font-semibold text-electric hover:underline">Full analytics</Link>
        </div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Unique anonymous visitors" value={report.uniqueVisitors} />
          <Stat label="Returning visitors" value={report.returningVisitors} />
          <Stat label="Searches" value={report.searches} />
          <Stat label="Retailer link clicks" value={report.retailerClicks} />
        </dl>
      </section>
    </div>
  );
}
