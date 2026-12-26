import type { Queryable } from "./db";
import type { AnalyticsEventInput } from "@/lib/analytics";
import type { DateRange } from "@/lib/date-range";

export async function recordAnalyticsEvent(db: Queryable, event: AnalyticsEventInput, visitorHash: string | null): Promise<void> {
  await db.query(
    `insert into public.analytics_events
       (session_id, visitor_hash, event_type, path, category_slug, product_slug, retailer_slug, search_query, result_count, device)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      event.sessionId,
      visitorHash,
      event.eventType,
      event.path,
      event.categorySlug,
      event.productSlug,
      event.retailerSlug,
      event.searchQuery,
      event.resultCount,
      event.device,
    ]
  );
}

export interface Ranked {
  label: string;
  count: number;
}

export interface AnalyticsReport {
  range: { label: string; from: string; to: string; preset: string };
  pageViews: number;
  sessions: number;
  uniqueVisitors: number;
  returningVisitors: number;
  productViews: number;
  categoryViews: number;
  searches: number;
  zeroResultSearches: number;
  comparisons: number;
  wishlistAdds: number;
  recommendations: number;
  retailerClicks: number;
  topProducts: Ranked[];
  topCategories: Ranked[];
  topSearches: Ranked[];
  topCompared: Ranked[];
  topRecommendedCategories: Ranked[];
  topRetailers: Ranked[];
  devices: Ranked[];
}

const TOP = 10;

/**
 * Figures for a date range. Every count is computed from recorded events; nothing is estimated.
 * Returning visitors are those with a recorded event inside the range and an earlier one before it.
 */
export async function analyticsReport(db: Queryable, range: DateRange): Promise<AnalyticsReport> {
  const window = [range.start.toISOString(), range.end.toISOString()];

  const totals = await db.query<Record<string, string>>(
    `select
       count(*) filter (where event_type in ('page_view','category_view','product_view'))::text as page_views,
       count(distinct session_id)::text as sessions,
       count(*) filter (where event_type = 'product_view')::text as product_views,
       count(*) filter (where event_type = 'category_view')::text as category_views,
       count(*) filter (where event_type = 'search')::text as searches,
       count(*) filter (where event_type = 'search' and result_count = 0)::text as zero_result_searches,
       count(*) filter (where event_type = 'compare_add')::text as comparisons,
       count(*) filter (where event_type = 'wishlist_add')::text as wishlist_adds,
       count(*) filter (where event_type = 'recommendation_completed')::text as recommendations,
       count(*) filter (where event_type = 'retailer_click')::text as retailer_clicks
     from public.analytics_events where occurred_at >= $1 and occurred_at < $2`,
    window
  );
  const visitors = await db.query<{ unique_visitors: string; returning_visitors: string }>(
    `with in_range as (
       select distinct visitor_hash from public.analytics_events
       where occurred_at >= $1 and occurred_at < $2 and visitor_hash is not null
     )
     select count(*)::text as unique_visitors,
            count(*) filter (where exists (
              select 1 from public.analytics_events e
              where e.visitor_hash = in_range.visitor_hash and e.occurred_at < $1
            ))::text as returning_visitors
     from in_range`,
    window
  );

  const ranked = async (sql: string): Promise<Ranked[]> => {
    const { rows } = await db.query<{ label: string; count: string }>(sql, window);
    return rows.map((r) => ({ label: r.label, count: Number(r.count) }));
  };
  const top = (column: string, eventType: string, extra = "") =>
    ranked(
      `select ${column} as label, count(*)::text as count from public.analytics_events
       where event_type = '${eventType}' and ${column} is not null and occurred_at >= $1 and occurred_at < $2 ${extra}
       group by ${column} order by count(*) desc, ${column} limit ${TOP}`
    );

  const t = totals.rows[0];
  const v = visitors.rows[0];
  return {
    range: { label: range.label, from: range.from, to: range.to, preset: range.preset },
    pageViews: Number(t?.page_views ?? 0),
    sessions: Number(t?.sessions ?? 0),
    uniqueVisitors: Number(v?.unique_visitors ?? 0),
    returningVisitors: Number(v?.returning_visitors ?? 0),
    productViews: Number(t?.product_views ?? 0),
    categoryViews: Number(t?.category_views ?? 0),
    searches: Number(t?.searches ?? 0),
    zeroResultSearches: Number(t?.zero_result_searches ?? 0),
    comparisons: Number(t?.comparisons ?? 0),
    wishlistAdds: Number(t?.wishlist_adds ?? 0),
    recommendations: Number(t?.recommendations ?? 0),
    retailerClicks: Number(t?.retailer_clicks ?? 0),
    topProducts: await top("product_slug", "product_view"),
    topCategories: await top("category_slug", "category_view"),
    topSearches: await top("search_query", "search"),
    topCompared: await top("product_slug", "compare_add"),
    topRecommendedCategories: await top("category_slug", "recommendation_completed"),
    topRetailers: await top("retailer_slug", "retailer_click"),
    devices: await ranked(
      `select device as label, count(*)::text as count from public.analytics_events
       where occurred_at >= $1 and occurred_at < $2 group by device order by count(*) desc`
    ),
  };
}
