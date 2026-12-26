import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { analyticsSummary } from "@/server/analytics-store";
import { FEEDBACK_STATUSES } from "@/server/feedback-store";
import { PRODUCTS, CATEGORIES } from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

const WINDOWS = [7, 30, 90] as const;

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const admin = await requireAdmin();
  const { days: rawDays } = await searchParams;
  const days = (WINDOWS as readonly number[]).includes(Number(rawDays)) ? Number(rawDays) : 7;

  const [statusRows, summary] = await Promise.all([
    admin.db.query<{ status: string; n: string }>(
      "select status, count(*)::text as n from public.feedback_submissions group by status"
    ),
    analyticsSummary(admin.db, days),
  ]);
  const byStatus = Object.fromEntries(statusRows.rows.map((r) => [r.status, Number(r.n)]));
  const feedbackTotal = FEEDBACK_STATUSES.reduce((sum, s) => sum + (byStatus[s] ?? 0), 0);

  return (
    <div className="grid gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Figures come only from recorded data. Times are shown in India Standard Time.</p>
        </div>
        <nav aria-label="Date range" className="flex gap-2">
          {WINDOWS.map((w) => (
            <Link
              key={w}
              href={`/admin?days=${w}`}
              aria-current={w === days ? "page" : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${w === days ? "border-electric bg-electric text-white" : "border-line hover:bg-surface-2"}`}
            >
              Last {w} days
            </Link>
          ))}
        </nav>
      </header>

      <section aria-labelledby="catalogue-h" className="grid gap-4">
        <h2 id="catalogue-h" className="text-lg font-bold">Catalogue</h2>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Products in the published snapshot" value={PRODUCTS.length} />
          <Stat label="Categories" value={CATEGORIES.length} />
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

      <section aria-labelledby="analytics-h" className="grid gap-4">
        <h2 id="analytics-h" className="text-lg font-bold">Website activity, last {days} days</h2>
        <p className="text-sm text-muted">
          Anonymous. Sessions are random browser-tab identifiers, so they are not people, and returning visitors cannot be counted.
        </p>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Page views" value={summary.pageViews} />
          <Stat label="Sessions" value={summary.sessions} />
          <Stat label="Product page views" value={summary.productViews} />
        </dl>
        <div className="grid gap-6 lg:grid-cols-3">
          <RankTable title="Most viewed products" rows={summary.topProducts.map((p) => ({ label: p.slug, views: p.views }))} />
          <RankTable
            title="Most viewed categories"
            rows={summary.topCategories.map((c) => ({ label: CATEGORIES.find((k) => k.id === c.slug)?.name ?? c.slug, views: c.views }))}
          />
          <RankTable title="Screen width" rows={summary.devices.map((d) => ({ label: d.device, views: d.views }))} />
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-2 text-2xl font-extrabold tabular-nums">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}

function RankTable({ title, rows }: { title: string; rows: { label: string; views: number }[] }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="text-sm font-bold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No activity recorded in this period.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="text-left text-xs text-muted">
            <tr><th scope="col" className="py-1 font-semibold">Name</th><th scope="col" className="py-1 text-right font-semibold">Views</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-line">
                <td className="py-2 pr-3 break-all">{r.label}</td>
                <td className="py-2 text-right tabular-nums">{r.views}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
