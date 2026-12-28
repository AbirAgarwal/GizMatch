-- Source management for the catalogue administrator.
--
-- The existing product_sources table links a product to a source. It is extended here, not replaced, with:
--   * fields: which product fields the source supports (for example battery_mah, launchedOn). Empty means
--     the source was recorded before field-level provenance existed, so it supports the whole record.
--   * notes: an administrator note (internal only; never shown publicly).
--   * removed_at: a source removed from a product is kept with a timestamp, never deleted, so history survives.
-- sources gains source_type (manufacturer, official_announcement or independent_publication). Existing rows
-- stay NULL until an administrator classifies them.
--
-- The public catalogue view must ignore removed associations, so it is recreated below with that one filter.
-- Its definition is otherwise identical to the version in 20261223000100_public_visibility.sql.

alter table public.sources add column if not exists source_type text
  check (source_type in ('manufacturer', 'official_announcement', 'independent_publication'));

alter table public.product_sources
  add column if not exists fields text[] not null default '{}',
  add column if not exists notes text check (notes is null or char_length(notes) <= 500),
  add column if not exists removed_at timestamptz;

-- Recreated public view (only change: removed associations are hidden).
create or replace view public.catalog_products with (security_invoker = true) as
select
  p.catalogue_position as position,
  jsonb_build_object(
    'id', p.legacy_id,
    'slug', p.slug,
    'name', p.name,
    'brandId', p.brand_id,
    'categoryId', p.category_id,
    'model', p.model,
    'keywords', to_jsonb(p.keywords),
    'overview', p.overview,
    'keyFeatures', to_jsonb(p.key_features),
    'pros', to_jsonb(p.pros),
    'cons', to_jsonb(p.cons),
    'startingPriceINR', base.amount::float8,
    'priceStatus', coalesce(base.price_status, 'unavailable'),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object('label', v.label, 'priceINR', vp.amount::float8)
                       order by v.position)
      from public.product_variants v
      left join lateral (
        select pr.amount
        from public.prices pr
        where pr.variant_id = v.id and pr.retailer_id is null and pr.price_status = 'verified'
        order by pr.observed_on desc, pr.created_at desc
        limit 1
      ) vp on true
      where v.product_id = p.id and public.variant_is_live(v.id)
    ), '[]'::jsonb),
    'launchedOn', to_char(p.launched_on, 'YYYY-MM-DD'),
    'announcedOn', to_char(p.announced_on, 'YYYY-MM-DD'),
    'releaseRegion', p.release_region,
    'popularityRank', p.popularity_rank,
    'verifiedRating', (
      select jsonb_build_object('score', r.score::float8, 'scale', r.scale, 'source', r.source_name)
      from public.product_verified_ratings r where r.product_id = p.id
    ),
    'status', p.status,
    'specs', coalesce((
      select jsonb_object_agg(s.spec_key,
               coalesce(to_jsonb(s.value_number), to_jsonb(s.value_text), to_jsonb(s.value_boolean)))
      from public.product_specs s where s.product_id = p.id
    ), '{}'::jsonb),
    'retailerIds', coalesce((
      select jsonb_agg(pr.retailer_id order by pr.position)
      from public.product_retailers pr where pr.product_id = p.id
    ), '[]'::jsonb),
    'retailerRatings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'retailerId', rr.retailer_id,
               'score', null::float8,
               'reviewCount', null::int,
               'productUrl', rr.product_url,
               'lastVerified', to_char(rr.last_verified, 'YYYY-MM-DD'))
             order by rr.position)
      from public.product_retailer_ratings rr where rr.product_id = p.id
    ), '[]'::jsonb),
    'qualityRatings', coalesce((
      select jsonb_agg(jsonb_build_object('label', q.label, 'score', q.score::float8)
                       order by q.position)
      from public.product_quality_ratings q where q.product_id = p.id
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
               'covers', ps.covers,
               'title', s.title,
               'url', s.url,
               'checkedOn', to_char(ps.checked_on, 'YYYY-MM-DD'))
             order by ps.position)
      from public.product_sources ps join public.sources s on s.id = ps.source_id
      where ps.product_id = p.id and ps.removed_at is null
    ), '[]'::jsonb),
    'images', coalesce((
      select jsonb_agg(jsonb_build_object(
               'src', i.public_path,
               'storageBucket', i.storage_bucket,
               'storagePath', i.storage_path,
               'alt', i.alt,
               'sourceUrl', i.source_url,
               'credit', i.credit,
               'license', i.license,
               'licenseUrl', i.license_url,
               'reviewStatus', i.review_status)
             order by i.position)
      from public.product_images i
      where i.product_id = p.id and i.review_status = 'approved'
    ), '[]'::jsonb),
    'source', jsonb_build_object('name', p.source_name, 'url', p.source_url),
    'dataCompiledOn', to_char(p.data_compiled_on, 'YYYY-MM-DD')
  ) as product
from public.products p
left join lateral (
  select pr.amount, pr.price_status
  from public.prices pr
  where pr.product_id = p.id and pr.variant_id is null and pr.retailer_id is null
    and pr.price_status = 'verified'
  order by pr.observed_on desc, pr.created_at desc
  limit 1
) base on true
where p.publication_status = 'published';;

-- The catalogue admin role may add sources (never change a shared URL), classify an unclassified source, and manage
-- its own product associations. Associations are never deleted: removal sets removed_at.
grant insert (url, title, source_type) on public.sources to gizmatch_admin;
create policy admin_update_source_type on public.sources for update to gizmatch_admin
  using (source_type is null) with check (true);
grant insert (product_id, position, source_id, covers, checked_on, fields, notes) on public.product_sources to gizmatch_admin;
grant update (covers, checked_on, fields, notes, removed_at) on public.product_sources to gizmatch_admin;
create policy admin_insert_product_sources on public.product_sources for insert to gizmatch_admin with check (true);
create policy admin_update_product_sources on public.product_sources for update to gizmatch_admin using (true) with check (true);
