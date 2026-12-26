-- Extends anonymous analytics: search, comparison, wishlist, recommendation and retailer-link events,
-- plus a keyed pseudonymous visitor value for unique and returning visitor counts.
-- visitor_hash is an HMAC of a random browser-local identifier. The raw identifier is never stored.
-- search_query is stored only when the search returned at least one result (see lib/analytics.ts).

alter table public.analytics_events drop constraint if exists analytics_events_event_type_check;
alter table public.analytics_events add constraint analytics_events_event_type_check check (event_type in (
  'page_view', 'category_view', 'product_view', 'search', 'compare_add', 'wishlist_add',
  'recommendation_completed', 'retailer_click'
));

alter table public.analytics_events add column if not exists visitor_hash text
  check (visitor_hash is null or char_length(visitor_hash) between 20 and 100);
alter table public.analytics_events add column if not exists search_query text
  check (search_query is null or char_length(search_query) between 1 and 60);
alter table public.analytics_events add column if not exists result_count integer
  check (result_count is null or result_count between 0 and 10000);
alter table public.analytics_events add column if not exists retailer_slug text
  check (retailer_slug is null or retailer_slug ~ '^[a-z0-9-]{1,60}$');

create index if not exists analytics_events_type_time_idx on public.analytics_events (event_type, occurred_at desc);
create index if not exists analytics_events_visitor_time_idx on public.analytics_events (visitor_hash, occurred_at);
