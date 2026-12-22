-- Public visibility of catalogue data.
--
-- Anonymous and signed-in readers may see only what has been verified or approved:
--   * prices: only price_status = 'verified'. Sample, estimated and unavailable prices are hidden.
--   * product images: only review_status = 'approved'. Legacy, pending and rejected images are hidden.
--   * retailer ratings: scores and review counts are not readable at all (column privileges).
--     The product listing URL stays readable, because a plain link is not a review count.
--   * product variants: only the public columns (id, product_id, position, label). Retired variants
--     are hidden by the row policy; the public does not need the retirement date.
--     Verification status, identity status, configuration keys, attributes and parse status are
--     internal and are not granted at all.
--   * product images: only the public columns. approved_by, licence working fields and
--     permission_source_id are internal.
--   * the new supporting tables (variant model codes, listings, market availability, spec facts):
--     no grant to anonymous or signed-in readers. Nothing public reads them yet.
--   * verification_events: not readable by anyone except through the owner (no policy, no grant).
--
-- Every grant below is an explicit column list. Table-level SELECT is never granted to anon or
-- authenticated on a table that holds internal columns.
--
-- The catalog_products view stays security_invoker, so row-level security still applies. The
-- view also filters on the same rules, so it returns the same answer for the owner role
-- (which bypasses RLS) as for anonymous readers.

-- ---------------------------------------------------------------- prices
drop policy product_child_read on public.prices;
create policy prices_public_read on public.prices for select to anon, authenticated
  using (
    price_status = 'verified'
    and exists (select 1 from public.products p where p.id = product_id and p.publication_status = 'published')
  );

-- ---------------------------------------------------------------- variants
-- The catalog_products view reads these columns. retired_at is NOT granted: the frontend never shows
-- retirement, so the public learns nothing from it. Retirement is checked by variant_is_live(), a
-- function that runs with its owner's rights and returns only a boolean. It is used by the row policy
-- and by the view, so every role (including the table owner, who bypasses row policies) gets the same
-- answer. A policy alone would not hide retired variants from the owner's view of the catalogue.
create or replace function public.variant_is_live(p_variant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Also requires a published product, so a direct call by anon reveals nothing about unpublished products.
  select exists (
    select 1 from public.product_variants v join public.products p on p.id = v.product_id
     where v.id = p_variant and v.retired_at is null and p.publication_status = 'published'
  );
$$;
revoke all on function public.variant_is_live(uuid) from public;
grant execute on function public.variant_is_live(uuid) to anon, authenticated, gizmatch_importer;

drop policy product_child_read on public.product_variants;
create policy product_variants_public_read on public.product_variants for select to anon, authenticated
  using (
    public.variant_is_live(id)
    and exists (select 1 from public.products p where p.id = product_id and p.publication_status = 'published')
  );
revoke select on public.product_variants from anon, authenticated;
grant select (id, product_id, position, label) on public.product_variants to anon, authenticated;

-- ---------------------------------------------------------------- images
drop policy product_child_read on public.product_images;
create policy product_images_public_read on public.product_images for select to anon, authenticated
  using (
    review_status = 'approved'
    and exists (select 1 from public.products p where p.id = product_id and p.publication_status = 'published')
  );
-- Public columns only: the ones the view returns, plus review_status for the row filter.
-- approved_by, licence_type, intended_use, the permission flags, retrieved_on, attribution_text
-- and permission_source_id are not granted.
revoke select on public.product_images from anon, authenticated;
-- id is an opaque key, like the product ids the products table already exposes. It reveals no review data.
grant select (id, product_id, position, public_path, storage_bucket, storage_path, alt, source_url,
  credit, license, license_url, review_status)
  on public.product_images to anon, authenticated;

-- ---------------------------------------------------------------- retailer ratings
-- Column privileges: the score and review count can no longer be selected by anonymous or
-- signed-in users, through the view or directly. The listing URL and dates remain readable.
revoke select on public.product_retailer_ratings from anon, authenticated;
grant select (product_id, retailer_id, position, product_url, last_verified)
  on public.product_retailer_ratings to anon, authenticated;

-- ---------------------------------------------------------------- supporting tables
-- No public consumer reads these tables yet. The website and the snapshot do not use market
-- availability, spec facts, model codes or retailer listings, so anonymous and signed-in readers
-- get no privilege on them at all. Before a consumer is added, it must be given an explicit column
-- list (never *), a read policy with the published/verified rules, and a negative test for every
-- reviewer or internal column. The reviewer and evidence columns must never be granted.
revoke all on public.variant_model_codes, public.variant_listings,
  public.market_availability, public.spec_facts from anon, authenticated;

-- ---------------------------------------------------------------- read model
-- Same keys and shapes as before, so the website and the snapshot keep working.
-- Changes: unverified prices are null, unverified images are excluded, retired variants are
-- excluded, retailer scores and counts are null.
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
      where ps.product_id = p.id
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
where p.publication_status = 'published';
