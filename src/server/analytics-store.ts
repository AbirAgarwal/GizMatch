import type { Queryable } from "./db";
import type { AnalyticsEventInput } from "@/lib/analytics";

export async function recordAnalyticsEvent(db: Queryable, event: AnalyticsEventInput): Promise<void> {
  await db.query(
    `insert into public.analytics_events (session_id, event_type, path, category_slug, product_slug, device)
     values ($1, $2, $3, $4, $5, $6)`,
    [event.sessionId, event.eventType, event.path, event.categorySlug, event.productSlug, event.device]
  );
}

export interface AnalyticsSummary {
  days: number;
  pageViews: number;
  /** Distinct pseudonymous browser-tab sessions. This is not a count of people or returning visitors. */
  sessions: number;
  productViews: number;
  topProducts: { slug: string; views: number }[];
  topCategories: { slug: string; views: number }[];
  devices: { device: string; views: number }[];
}

export async function analyticsSummary(db: Queryable, days: number): Promise<AnalyticsSummary> {
  const since = `now() - make_interval(days => $1::int)`;
  const totals = await db.query<{ page_views: string; sessions: string; product_views: string }>(
    `select count(*)::text as page_views,
            count(distinct session_id)::text as sessions,
            count(*) filter (where event_type = 'product_view')::text as product_views
     from public.analytics_events where occurred_at >= ${since}`,
    [days]
  );
  const products = await db.query<{ slug: string; views: string }>(
    `select product_slug as slug, count(*)::text as views from public.analytics_events
     where event_type = 'product_view' and occurred_at >= ${since}
     group by product_slug order by count(*) desc, product_slug limit 10`,
    [days]
  );
  const categories = await db.query<{ slug: string; views: string }>(
    `select category_slug as slug, count(*)::text as views from public.analytics_events
     where event_type = 'category_view' and occurred_at >= ${since}
     group by category_slug order by count(*) desc, category_slug limit 10`,
    [days]
  );
  const devices = await db.query<{ device: string; views: string }>(
    `select device, count(*)::text as views from public.analytics_events
     where occurred_at >= ${since} group by device order by count(*) desc`,
    [days]
  );
  const t = totals.rows[0];
  return {
    days,
    pageViews: Number(t?.page_views ?? 0),
    sessions: Number(t?.sessions ?? 0),
    productViews: Number(t?.product_views ?? 0),
    topProducts: products.rows.map((r) => ({ slug: r.slug, views: Number(r.views) })),
    topCategories: categories.rows.map((r) => ({ slug: r.slug, views: Number(r.views) })),
    devices: devices.rows.map((r) => ({ device: r.device, views: Number(r.views) })),
  };
}
