import Link from "next/link";
import { requireAdmin } from "@/server/admin-guard";
import { analyticsReport } from "@/server/analytics-store";
import { istDateString, resolveRange } from "@/lib/date-range";
import { getCategories, getProducts } from "@/lib/data";
import { RankTable, Stat } from "@/components/admin/AnalyticsWidgets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics" };

type SearchParams = { range?: string; from?: string; to?: string };

const PRESETS = [
  { key: "day", label: "Daily (24 hours)" },
  { key: "week", label: "Weekly (7 days)" },
  { key: "month", label: "Monthly (30 days)" },
] as const;

const productName = (slug: string) => getProducts().find((p) => p.slug === slug)?.name ?? slug;
const categoryName = (slug: string) => getCategories().find((c) => c.id === slug)?.name ?? slug;

const PILL = "rounded-full border px-3 py-1.5 text-sm font-semibold";

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const range = resolveRange(params, Date.now());
  const today = istDateString(new Date());

  if ("error" in range) {
    return (
      <div className="grid gap-6">
        <Header />
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {range.error}
        </p>
        <CustomRangeForm from={params.from ?? today} to={params.to ?? today} />
      </div>
    );
  }

  const report = await analyticsReport(admin.db, range);

  return (
    <div className="grid gap-8">
      <Header />

      <nav aria-label="Date range" className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Link
            key={p.key}
            href={`/admin/analytics?range=${p.key}`}
            aria-current={range.preset === p.key ? "page" : undefined}
            className={`${PILL} ${range.preset === p.key ? "border-electric bg-electric text-white" : "border-line hover:bg-surface-2"}`}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <CustomRangeForm from={range.from} to={range.to} />

      <section aria-labelledby="range-h" className="grid gap-2">
        <h2 id="range-h" className="text-lg font-bold">{report.range.label}</h2>
        <p className="text-sm text-muted">
          Counts come only from recorded events. Browsers that opted out, or that send Global Privacy Control or Do Not Track, are not counted.
          A &ldquo;unique visitor&rdquo; is a browser with a stored random identifier, not a named person.
        </p>
      </section>

      <section aria-labelledby="visitors-h" className="grid gap-4">
        <h3 id="visitors-h" className="text-base font-bold">Visitors</h3>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Unique anonymous visitors" value={report.uniqueVisitors} hint="Browsers with a stored random identifier" />
          <Stat label="Returning visitors" value={report.returningVisitors} hint="Active in this range and before it" />
          <Stat label="Browser-tab sessions" value={report.sessions} hint="Random per tab; not people" />
          <Stat label="Page views" value={report.pageViews} />
        </dl>
      </section>

      <section aria-labelledby="activity-h" className="grid gap-4">
        <h3 id="activity-h" className="text-base font-bold">Activity</h3>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Product views" value={report.productViews} />
          <Stat label="Category views" value={report.categoryViews} />
          <Stat label="Searches" value={report.searches} />
          <Stat label="Searches with no results" value={report.zeroResultSearches} />
          <Stat label="Comparisons added" value={report.comparisons} />
          <Stat label="Wishlist additions" value={report.wishlistAdds} />
          <Stat label="Recommendations completed" value={report.recommendations} />
          <Stat label="Retailer link clicks" value={report.retailerClicks} />
        </dl>
      </section>

      <section aria-labelledby="popular-h" className="grid gap-4">
        <h3 id="popular-h" className="text-base font-bold">Most popular</h3>
        <div className="grid gap-6 lg:grid-cols-2">
          <RankTable title="Products by views" rows={report.topProducts.map((r) => ({ label: productName(r.label), count: r.count }))} />
          <RankTable title="Categories by views" rows={report.topCategories.map((r) => ({ label: categoryName(r.label), count: r.count }))} />
          <RankTable
            title="Search terms that returned results"
            rows={report.topSearches}
            empty="No searches with results in this range. Searches that found nothing are counted but their text is not stored."
          />
          <RankTable title="Products added to compare" rows={report.topCompared.map((r) => ({ label: productName(r.label), count: r.count }))} />
          <RankTable
            title="Recommendations completed by category"
            rows={report.topRecommendedCategories.map((r) => ({ label: categoryName(r.label), count: r.count }))}
          />
          <RankTable title="Retailer link clicks" rows={report.topRetailers} />
          <RankTable title="Screen size of visitors" rows={report.devices} />
        </div>
      </section>
    </div>
  );
}

function Header() {
  return (
    <header>
      <h1 className="text-2xl font-extrabold tracking-tight">Analytics</h1>
      <p className="mt-1 text-sm text-muted">Anonymous website activity. Times are India Standard Time.</p>
    </header>
  );
}

function CustomRangeForm({ from, to }: { from: string; to: string }) {
  return (
    <form action="/admin/analytics" method="get" className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[auto_auto_auto] sm:items-end">
      <input type="hidden" name="range" value="custom" />
      <label className="grid gap-1 text-sm font-semibold">
        From (IST)
        <input type="date" name="from" defaultValue={from} required className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        To (IST)
        <input type="date" name="to" defaultValue={to} required className="rounded-lg border border-line bg-surface-2 px-3 py-2 font-normal" />
      </label>
      <button type="submit" className="min-h-10 rounded-full bg-electric px-4 text-sm font-semibold text-white">
        Apply custom range
      </button>
    </form>
  );
}
