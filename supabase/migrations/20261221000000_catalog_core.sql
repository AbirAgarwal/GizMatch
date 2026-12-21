-- GizMatch catalogue: core schema.
-- Source of truth for product catalogue data. Applied by the Supabase CLI or the
-- repository importer (scripts/catalog/import.ts). Safe to apply to an empty project.
--
-- Conventions
--   * A spec row with every value column NULL means "known to be unknown" (the source
--     recorded null). A missing row means the field was never recorded. The API
--     returns both as null, so no value is ever invented.
--   * Prices are stored with an explicit status. Amount is NULL exactly when the
--     status is 'unavailable'.
--   * Every product-level and child row is readable only while its product is
--     published. Writes are not granted to anon or authenticated at all.

-- ---------------------------------------------------------------- reference data
create table public.brands (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  origin text not null check (origin in ('Indian', 'International')),
  website text not null check (website ~ '^https://')
);

create table public.categories (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  short_name text not null,
  path text not null unique check (path ~ '^/[a-z0-9-]+$'),
  description text not null,
  icon text not null,
  accent text not null,
  sort_order int not null default 0
);

create table public.retailers (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  homepage text not null check (homepage ~ '^https://')
);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  url text not null unique check (url ~ '^https://'),
  title text not null
);

-- ---------------------------------------------------------------- products
create table public.products (
  id uuid primary key default gen_random_uuid(),
  -- Existing public identifier (JSON "id"). Kept so image mappings and any external
  -- references remain valid. Never changes after import.
  legacy_id text not null unique check (legacy_id ~ '^[a-z0-9-]+$'),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  brand_id text not null references public.brands (id),
  category_id text not null references public.categories (id),
  name text not null,
  model text not null,
  overview text not null,
  keywords text[] not null default '{}',
  key_features text[] not null default '{}',
  pros text[] not null default '{}',
  cons text[] not null default '{}',
  status text not null check (status in ('current', 'discontinued', 'unknown')),
  launched_on date not null,
  announced_on date,
  release_region text,
  popularity_rank int check (popularity_rank is null or popularity_rank > 0),
  source_name text not null,
  source_url text check (source_url is null or source_url ~ '^https://'),
  data_compiled_on date not null,
  publication_status text not null default 'draft'
    check (publication_status in ('draft', 'published', 'archived')),
  -- Position in the catalogue order, so the API returns products in the same order.
  catalogue_position int not null check (catalogue_position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Duplicate guard: one record per brand and model (case-insensitive).
create unique index products_brand_model_key on public.products (brand_id, lower(model));
create index products_category_status_idx on public.products (category_id, publication_status);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null check (position >= 0),
  label text not null,
  unique (product_id, position),
  unique (product_id, label)
);

-- ---------------------------------------------------------------- prices
-- One row per (product, variant, retailer, region, observed date). A NULL variant or
-- retailer means the price applies to the product as a whole.
create table public.prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete cascade,
  retailer_id text references public.retailers (id),
  region text not null default 'IN',
  currency text not null default 'INR' check (currency = 'INR'),
  amount numeric(12, 2) check (amount is null or amount > 0),
  price_status text not null check (price_status in ('verified', 'estimated', 'sample', 'unavailable')),
  observed_on date not null,
  source_id uuid references public.sources (id),
  created_at timestamptz not null default now(),
  check ((price_status = 'unavailable') = (amount is null)),
  check (price_status <> 'verified' or source_id is not null)
);

create unique index prices_snapshot_key
  on public.prices (product_id, variant_id, retailer_id, region, observed_on) nulls not distinct;

-- ---------------------------------------------------------------- specifications
create table public.spec_definitions (
  category_id text not null references public.categories (id),
  spec_key text not null check (spec_key ~ '^[a-z][a-z0-9_]*$'),
  label text not null,
  value_type text not null check (value_type in ('number', 'text', 'boolean')),
  unit text,
  group_title text not null,
  primary key (category_id, spec_key)
);

create table public.product_specs (
  product_id uuid not null references public.products (id) on delete cascade,
  category_id text not null,
  spec_key text not null,
  value_number numeric,
  value_text text,
  value_boolean boolean,
  primary key (product_id, spec_key),
  foreign key (category_id, spec_key) references public.spec_definitions (category_id, spec_key),
  check (num_nonnulls(value_number, value_text, value_boolean) <= 1)
);

-- Enforces that a spec belongs to its product's category and holds the declared type.
create or replace function public.validate_product_spec()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  product_category text;
  declared_type text;
begin
  select category_id into product_category from public.products where id = new.product_id;
  if product_category is distinct from new.category_id then
    raise exception 'spec % belongs to category %, but the product is in %',
      new.spec_key, new.category_id, product_category;
  end if;

  select value_type into declared_type
  from public.spec_definitions
  where category_id = new.category_id and spec_key = new.spec_key;

  if declared_type = 'number' and (new.value_text is not null or new.value_boolean is not null)
     or declared_type = 'text' and (new.value_number is not null or new.value_boolean is not null)
     or declared_type = 'boolean' and (new.value_number is not null or new.value_text is not null) then
    raise exception 'spec % must hold a % value', new.spec_key, declared_type;
  end if;
  return new;
end;
$$;

create trigger product_specs_validate
  before insert or update on public.product_specs
  for each row execute function public.validate_product_spec();

-- ---------------------------------------------------------------- retailers, ratings
create table public.product_retailers (
  product_id uuid not null references public.products (id) on delete cascade,
  retailer_id text not null references public.retailers (id),
  position int not null check (position >= 0),
  primary key (product_id, retailer_id),
  unique (product_id, position)
);

create table public.product_retailer_ratings (
  product_id uuid not null,
  retailer_id text not null,
  position int not null check (position >= 0),
  score numeric(2, 1) not null check (score between 0 and 5),
  review_count int not null check (review_count >= 0),
  product_url text not null check (product_url ~ '^https://'),
  last_verified date not null,
  primary key (product_id, retailer_id),
  unique (product_id, position),
  foreign key (product_id, retailer_id)
    references public.product_retailers (product_id, retailer_id) on delete cascade
);

create table public.product_verified_ratings (
  product_id uuid primary key references public.products (id) on delete cascade,
  score numeric(2, 1) not null check (score between 0 and 5),
  scale int not null default 5 check (scale = 5),
  source_name text not null
);

create table public.product_quality_ratings (
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null check (position >= 0),
  label text not null,
  score numeric not null,
  primary key (product_id, position)
);

-- ---------------------------------------------------------------- sources, images
create table public.product_sources (
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null check (position >= 0),
  source_id uuid not null references public.sources (id),
  covers text not null,
  checked_on date not null,
  primary key (product_id, position)
);

-- Images. Legacy images keep their existing public path and are marked
-- 'legacy_unverified' because no licence was recorded for them. New images must be
-- stored in the product-images bucket and approved with full licence details.
create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  position int not null check (position >= 0),
  storage_bucket text,
  storage_path text,
  public_path text,
  alt text not null,
  source_url text check (source_url is null or source_url ~ '^https://'),
  credit text,
  license text,
  license_url text check (license_url is null or license_url ~ '^https://'),
  review_status text not null
    check (review_status in ('pending', 'approved', 'rejected', 'legacy_unverified')),
  created_at timestamptz not null default now(),
  unique (product_id, position),
  check (num_nonnulls(storage_path, public_path) = 1),
  check (storage_path is null or storage_bucket is not null),
  -- The bucket follows the review status. Only approved objects may sit in the public
  -- bucket. Pending and rejected objects live in the private bucket, which has no
  -- public access at all.
  check (storage_bucket is null or storage_bucket in ('product-images', 'product-images-pending')),
  check (review_status <> 'approved' or storage_bucket = 'product-images'),
  check (review_status not in ('pending', 'rejected')
    or (storage_bucket = 'product-images-pending' and storage_path is not null)),
  check (review_status <> 'legacy_unverified' or public_path is not null),
  check (review_status <> 'approved'
    or (storage_path is not null and credit is not null and license is not null
        and license_url is not null and source_url is not null))
);

-- ---------------------------------------------------------------- read model
-- One JSON document per published product, in the shape the website uses. It runs with
-- the caller's rights (security_invoker), so row-level security still applies.
create view public.catalog_products with (security_invoker = true) as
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
      join public.prices vp on vp.variant_id = v.id and vp.retailer_id is null
      where v.product_id = p.id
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
               'score', rr.score::float8,
               'reviewCount', rr.review_count,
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
      where i.product_id = p.id and i.review_status in ('approved', 'legacy_unverified')
    ), '[]'::jsonb),
    'source', jsonb_build_object('name', p.source_name, 'url', p.source_url),
    'dataCompiledOn', to_char(p.data_compiled_on, 'YYYY-MM-DD')
  ) as product
from public.products p
left join lateral (
  select pr.amount, pr.price_status
  from public.prices pr
  where pr.product_id = p.id and pr.variant_id is null and pr.retailer_id is null
  order by pr.observed_on desc, pr.created_at desc
  limit 1
) base on true
where p.publication_status = 'published';

-- ---------------------------------------------------------------- row-level security
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.retailers enable row level security;
alter table public.sources enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.prices enable row level security;
alter table public.spec_definitions enable row level security;
alter table public.product_specs enable row level security;
alter table public.product_retailers enable row level security;
alter table public.product_retailer_ratings enable row level security;
alter table public.product_verified_ratings enable row level security;
alter table public.product_quality_ratings enable row level security;
alter table public.product_sources enable row level security;
alter table public.product_images enable row level security;

create policy reference_read on public.brands for select to anon, authenticated using (true);
create policy reference_read on public.categories for select to anon, authenticated using (true);
create policy reference_read on public.retailers for select to anon, authenticated using (true);
create policy reference_read on public.spec_definitions for select to anon, authenticated using (true);

create policy published_product_read on public.products for select to anon, authenticated
  using (publication_status = 'published');

create policy product_child_read on public.product_variants for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.prices for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_specs for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_retailers for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_retailer_ratings for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_verified_ratings for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_quality_ratings for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_sources for select to anon, authenticated
  using (exists (select 1 from public.products p
                 where p.id = product_id and p.publication_status = 'published'));
create policy product_child_read on public.product_images for select to anon, authenticated
  using (review_status in ('approved', 'legacy_unverified') and exists (
    select 1 from public.products p
    where p.id = product_id and p.publication_status = 'published'));

create policy source_read on public.sources for select to anon, authenticated
  using (exists (select 1 from public.product_sources ps
                 join public.products p on p.id = ps.product_id
                 where ps.source_id = id and p.publication_status = 'published'));

-- Reads only. No insert, update or delete policy exists for anon or authenticated, and
-- the grants below remove those privileges too. The service role bypasses RLS and is
-- used only by the importer, outside the browser.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
revoke all on function public.validate_product_spec() from public, anon, authenticated;

-- Future tables must not inherit write grants for anon or authenticated.
alter default privileges in schema public revoke all on tables from anon, authenticated;
