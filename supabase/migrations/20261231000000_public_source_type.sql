-- Public source type. The public view now includes each source's classification (manufacturer,
-- official_announcement or independent_publication) so product pages can show it beside the name and date.
-- Internal notes are still not exposed. Everything else in the view is unchanged from 20261230000000.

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
               'sourceType', s.source_type,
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
