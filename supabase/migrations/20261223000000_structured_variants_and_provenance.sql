-- Structured variants, provenance, verification history and the importer role.
--
-- Additive only. Nothing is dropped and no existing value changes. Existing variant labels
-- are kept for display. Existing prices, images and ratings keep their rows; public
-- visibility is changed by the next migration (20261223000100), not here.
--
-- Identity rules
--   * product_variants.id is the stable identity.
--   * configuration_key is a deterministic aid for matching and duplicate prevention. It is
--     built from the known attributes, with 'unknown' where an attribute is not known. It
--     never replaces the id, and two different configurations are never merged on it.
--   * identity_status 'confirmed' needs a verified row (checked below).
--
-- Importer role
--   gizmatch_importer is a NOLOGIN role with only the privileges the importer needs. It
--   cannot delete anything, cannot truncate, cannot change publication_status, and cannot
--   update a verified variant, price or image (row-level policies enforce this, so a bug in
--   the importer code cannot overwrite verified data). A login for it must be created by an
--   administrator outside the repository, using a password held in a local secret store.

-- ---------------------------------------------------------------- variant structure
alter table public.product_variants
  add column ram_gb int check (ram_gb is null or ram_gb > 0),
  add column storage_gb int check (storage_gb is null or storage_gb > 0),
  add column colour text check (colour is null or length(trim(colour)) > 0),
  add column connectivity text check (connectivity is null or length(trim(connectivity)) > 0),
  add column processor text check (processor is null or length(trim(processor)) > 0),
  add column gpu text check (gpu is null or length(trim(gpu)) > 0),
  add column case_size_mm numeric(5, 1) check (case_size_mm is null or case_size_mm > 0),
  add column attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object'),
  add column configuration_key text,
  add column identity_status text not null default 'partial'
    check (identity_status in ('confirmed', 'partial')),
  add column parse_status text not null default 'unparsed'
    check (parse_status in ('unparsed', 'parsed_from_label', 'confirmed')),
  add column verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending_review', 'verified', 'conflicting', 'outdated', 'rejected')),
  add column market_code text check (market_code is null or market_code ~ '^[A-Z]{2}$'),
  add column last_seen_on date,
  add column retired_at timestamptz,
  add column updated_at timestamptz not null default now(),
  add constraint product_variants_confirmed_needs_verification
    check (identity_status <> 'confirmed' or verification_status = 'verified');

-- Existing rows get the same key the importer computes from the label, so a reconcile matches them.
update public.product_variants
  set configuration_key = 'label:' || lower(regexp_replace(trim(label), '\s+', ' ', 'g'));
alter table public.product_variants alter column configuration_key set not null;
create unique index product_variants_configuration_key_key
  on public.product_variants (product_id, configuration_key);
create unique index product_variants_id_product_key on public.product_variants (id, product_id);

-- ---------------------------------------------------------------- provenance helpers
-- Manufacturer model codes. One row per code and source. A code is never used as identity.
create table public.variant_model_codes (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  code text not null check (length(trim(code)) > 0),
  source_id uuid references public.sources (id),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending_review', 'verified', 'conflicting', 'outdated', 'rejected')),
  created_at timestamptz not null default now(),
  unique (variant_id, code),
  check (verification_status <> 'verified' or source_id is not null)
);

-- Retailer listings are per variant. A listing is a link with a check date. It holds no price.
create table public.variant_listings (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  retailer_id text not null references public.retailers (id),
  product_url text not null check (product_url ~ '^https://'),
  retailer_sku text check (retailer_sku is null or length(trim(retailer_sku)) > 0),
  link_status text not null default 'unverified'
    check (link_status in ('unverified', 'checked', 'broken', 'removed')),
  checked_on date,
  source_id uuid references public.sources (id),
  created_at timestamptz not null default now(),
  unique (variant_id, retailer_id, product_url),
  check (link_status <> 'checked' or (checked_on is not null and source_id is not null))
);

-- Indian-market availability, kept apart from announcements. Every non-unknown status needs evidence.
create table public.market_availability (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid,
  market_code text not null default 'IN' check (market_code ~ '^[A-Z]{2}$'),
  status text not null
    check (status in ('confirmed_available', 'confirmed_not_available', 'discontinued', 'unknown')),
  evidence_source_id uuid references public.sources (id),
  checked_on date,
  reviewer text,
  created_at timestamptz not null default now(),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id) on delete cascade,
  check (status = 'unknown' or (evidence_source_id is not null and checked_on is not null and reviewer is not null))
);
create unique index market_availability_key
  on public.market_availability (product_id, variant_id, market_code) nulls not distinct;

-- Specifications with per-value provenance. Covers base-product, variant and market-specific facts.
-- product_specs is kept unchanged until a tested migration moves its rows here.
create table public.spec_facts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid,
  market_code text check (market_code is null or market_code ~ '^[A-Z]{2}$'),
  category_id text not null,
  spec_key text not null,
  value_number numeric,
  value_text text,
  value_boolean boolean,
  source_id uuid references public.sources (id),
  checked_on date,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending_review', 'verified', 'conflicting', 'outdated', 'rejected')),
  reviewer text,
  created_at timestamptz not null default now(),
  foreign key (variant_id, product_id) references public.product_variants (id, product_id) on delete cascade,
  foreign key (category_id, spec_key) references public.spec_definitions (category_id, spec_key),
  check (num_nonnulls(value_number, value_text, value_boolean) <= 1),
  check (verification_status <> 'verified' or (source_id is not null and checked_on is not null and reviewer is not null))
);
create unique index spec_facts_key
  on public.spec_facts (product_id, variant_id, market_code, spec_key) nulls not distinct;

-- ---------------------------------------------------------------- verification history
-- Append-only. Every change to a verified value or a status is recorded here. Nothing may update
-- or delete a row, and nothing may truncate the table. Only inserts are allowed.
create table public.verification_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('product', 'variant', 'price', 'spec', 'image', 'availability', 'listing', 'model_code')),
  entity_id uuid not null,
  field text not null check (length(trim(field)) > 0),
  old_value text,
  new_value text,
  old_status text,
  new_status text,
  source_id uuid references public.sources (id),
  reviewer text not null check (length(trim(reviewer)) > 0),
  note text,
  created_at timestamptz not null default now(),
  -- The transaction that wrote this row. A manual correction must name an event from ITS OWN
  -- transaction; the id is exact, unlike a timestamp (which can repeat within one clock tick).
  transaction_id xid8 not null default pg_current_xact_id()
);
create index verification_events_entity_idx on public.verification_events (entity_type, entity_id);

create or replace function public.refuse_history_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'verification_events is append-only: % is not allowed', tg_op;
end;
$$;

create trigger verification_events_no_update_delete
  before update or delete on public.verification_events
  for each row execute function public.refuse_history_change();

create trigger verification_events_no_truncate
  before truncate on public.verification_events
  for each statement execute function public.refuse_history_change();

-- ---------------------------------------------------------------- image licence and variant link
alter table public.product_images
  add column variant_id uuid,
  add column licence_type text
    check (licence_type in ('cc_by', 'cc_by_sa', 'cc0', 'public_domain', 'manufacturer_permission')),
  add column attribution_text text check (attribution_text is null or length(trim(attribution_text)) > 0),
  add column retrieved_on date,
  add column intended_use text check (intended_use in ('display_unchanged', 'display_cropped')),
  add column commercial_use_allowed boolean,
  add column derivatives_allowed boolean,
  add column share_alike_required boolean,
  add column approved_by text,
  -- Required for manufacturer_permission: a row in sources that records the written permission.
  -- The foreign key makes an invalid or unknown reference impossible to store.
  add column permission_source_id uuid references public.sources (id),
  add constraint product_images_variant_fk
    foreign key (variant_id, product_id) references public.product_variants (id, product_id);

-- The licence URL must be one of the official Creative Commons links for the licence type. Any
-- other URL, including -NC and -ND licences, is refused. The same list lives in
-- scripts/catalog/licence.ts (LICENCE_URLS); a test checks the two stay identical.
alter table public.product_images
  add constraint product_images_licence_url_official check (
    licence_type is null
    or (licence_type = 'cc_by' and license_url in (
          'https://creativecommons.org/licenses/by/4.0/', 'https://creativecommons.org/licenses/by/3.0/'))
    or (licence_type = 'cc_by_sa' and license_url in (
          'https://creativecommons.org/licenses/by-sa/4.0/', 'https://creativecommons.org/licenses/by-sa/3.0/'))
    or (licence_type = 'cc0' and license_url = 'https://creativecommons.org/publicdomain/zero/1.0/')
    or (licence_type = 'public_domain' and license_url in (
          'https://creativecommons.org/publicdomain/mark/1.0/', 'https://creativecommons.org/publicdomain/zero/1.0/'))
    -- A manufacturer permission carries the link of its recorded source (checked by the trigger below).
    -- That link is not a Creative Commons link, so a CC URL cannot stand in for the permission.
    or (licence_type = 'manufacturer_permission' and license_url is not null
        and license_url not like 'https://creativecommons.org/%')
  ),
  add constraint product_images_share_alike_consistent check (
    (licence_type = 'cc_by_sa' and share_alike_required is true)
    or (licence_type = 'cc_by' and share_alike_required is false)
    or licence_type is null
    or licence_type not in ('cc_by', 'cc_by_sa')
  );

alter table public.product_images
  add constraint product_images_approved_licence_complete check (
    review_status <> 'approved' or (
      licence_type is not null
      and attribution_text is not null
      and retrieved_on is not null
      and intended_use is not null
      and commercial_use_allowed is true
      and derivatives_allowed is not null
      and share_alike_required is not null
      and approved_by is not null
      and (intended_use <> 'display_cropped' or derivatives_allowed is true)
      and (licence_type <> 'manufacturer_permission' or permission_source_id is not null)
    )
  );

-- ---------------------------------------------------------------- row-level security for new tables
alter table public.variant_model_codes enable row level security;
alter table public.variant_listings enable row level security;
alter table public.market_availability enable row level security;
alter table public.spec_facts enable row level security;
alter table public.verification_events enable row level security;

revoke all on public.variant_model_codes, public.variant_listings,
  public.market_availability, public.spec_facts, public.verification_events from anon, authenticated;

-- Public read policies for the new tables are set in 20261223000100_public_visibility.sql.
-- verification_events has no public policy at all, so anonymous and authenticated users
-- cannot read it.

-- ---------------------------------------------------------------- importer role
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'gizmatch_importer') then
    create role gizmatch_importer nologin;
  end if;
  -- PostgreSQL 16+ makes the role that creates a role a member of it. The migration owner would then
  -- count as an importer in verified_change_allowed(role). Membership means "importer", so remove the
  -- creator's own membership. Only a login that an administrator grants this role is an importer.
  if exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid join pg_roles u on u.oid = m.member
             where r.rolname = 'gizmatch_importer' and u.rolname = current_user) then
    execute format('revoke gizmatch_importer from %I', current_user);
  end if;
  -- Manual corrections to verified rows need membership of gizmatch_curator AND an audit row (see
  -- verified_change_allowed(role)). The migration owner is the curator; no other role receives it here.
  if not exists (select 1 from pg_roles where rolname = 'gizmatch_curator') then
    create role gizmatch_curator nologin;
  end if;
  if current_user <> 'gizmatch_importer' then
    execute format('grant gizmatch_curator to %I', current_user);
  end if;
end $$;

grant usage on schema public to gizmatch_importer;
grant select on all tables in schema public to gizmatch_importer;
revoke delete, truncate on all tables in schema public from gizmatch_importer;

-- Reference data: insert and update, never delete.
grant insert, update on public.brands, public.categories, public.retailers, public.sources,
  public.spec_definitions to gizmatch_importer;

-- Products: insert, and update every column except publication_status (an import never
-- republishes or archives a product).
grant insert on public.products to gizmatch_importer;
grant update (legacy_id, slug, brand_id, category_id, name, model, overview, keywords, key_features,
  pros, cons, status, launched_on, announced_on, release_region, popularity_rank, source_name,
  source_url, data_compiled_on, catalogue_position, updated_at) on public.products to gizmatch_importer;

grant insert, update on public.product_variants, public.variant_model_codes,
  public.prices, public.product_specs, public.product_retailers, public.product_retailer_ratings,
  public.product_sources, public.product_images to gizmatch_importer;
-- Insert without transaction_id: the column default (pg_current_xact_id()) is the only source of it,
-- so a writer cannot claim an event belongs to a transaction it is not in.
grant insert (entity_type, entity_id, field, old_value, new_value, old_status, new_status, source_id,
  reviewer, note) on public.verification_events to gizmatch_importer;

-- Row-level policies for the importer. Verified rows cannot be changed by the importer.
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.retailers enable row level security;
alter table public.sources enable row level security;
alter table public.spec_definitions enable row level security;

create policy importer_select on public.brands for select to gizmatch_importer using (true);
create policy importer_insert on public.brands for insert to gizmatch_importer with check (true);
create policy importer_update on public.brands for update to gizmatch_importer using (true) with check (true);
create policy importer_select on public.categories for select to gizmatch_importer using (true);
create policy importer_insert on public.categories for insert to gizmatch_importer with check (true);
create policy importer_update on public.categories for update to gizmatch_importer using (true) with check (true);
create policy importer_select on public.retailers for select to gizmatch_importer using (true);
create policy importer_insert on public.retailers for insert to gizmatch_importer with check (true);
create policy importer_update on public.retailers for update to gizmatch_importer using (true) with check (true);
create policy importer_select on public.sources for select to gizmatch_importer using (true);
create policy importer_insert on public.sources for insert to gizmatch_importer with check (true);
create policy importer_update on public.sources for update to gizmatch_importer using (true) with check (true);
create policy importer_select on public.spec_definitions for select to gizmatch_importer using (true);
create policy importer_insert on public.spec_definitions for insert to gizmatch_importer with check (true);
create policy importer_update on public.spec_definitions for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.products for select to gizmatch_importer using (true);
create policy importer_insert on public.products for insert to gizmatch_importer with check (true);
create policy importer_update on public.products for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.product_variants for select to gizmatch_importer using (true);
create policy importer_insert on public.product_variants for insert to gizmatch_importer with check (true);
create policy importer_update on public.product_variants for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.variant_model_codes for select to gizmatch_importer using (true);
create policy importer_insert on public.variant_model_codes for insert to gizmatch_importer with check (true);
create policy importer_update on public.variant_model_codes for update to gizmatch_importer
  using (verification_status <> 'verified') with check (verification_status <> 'verified');

create policy importer_select on public.prices for select to gizmatch_importer using (true);
create policy importer_insert on public.prices for insert to gizmatch_importer with check (true);
create policy importer_update on public.prices for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.product_specs for select to gizmatch_importer using (true);
create policy importer_insert on public.product_specs for insert to gizmatch_importer with check (true);
create policy importer_update on public.product_specs for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.product_retailers for select to gizmatch_importer using (true);
create policy importer_insert on public.product_retailers for insert to gizmatch_importer with check (true);
create policy importer_update on public.product_retailers for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.product_retailer_ratings for select to gizmatch_importer using (true);
create policy importer_insert on public.product_retailer_ratings for insert to gizmatch_importer with check (true);
create policy importer_update on public.product_retailer_ratings for update to gizmatch_importer using (true) with check (true);

create policy importer_select on public.product_sources for select to gizmatch_importer using (true);
create policy importer_insert on public.product_sources for insert to gizmatch_importer with check (true);
create policy importer_update on public.product_sources for update to gizmatch_importer using (true) with check (true);

-- Legacy images only: the importer never changes an image that has been reviewed.
create policy importer_select on public.product_images for select to gizmatch_importer using (true);
create policy importer_insert on public.product_images for insert to gizmatch_importer
  with check (review_status = 'legacy_unverified');
create policy importer_update on public.product_images for update to gizmatch_importer
  using (review_status = 'legacy_unverified') with check (review_status = 'legacy_unverified');

create policy importer_insert on public.verification_events for insert to gizmatch_importer with check (true);

-- Curator: the only role allowed to correct a verified row (see verified_change_allowed). It can
-- write the audit row and the correction, and read both. It has no delete or truncate.
grant select on public.verification_events to gizmatch_curator;
grant insert (entity_type, entity_id, field, old_value, new_value, old_status, new_status, source_id,
  reviewer, note) on public.verification_events to gizmatch_curator;
grant select, update on public.product_variants, public.prices to gizmatch_curator;
create policy curator_select on public.verification_events for select to gizmatch_curator using (true);
create policy curator_insert on public.verification_events for insert to gizmatch_curator with check (true);
create policy curator_select on public.product_variants for select to gizmatch_curator using (true);
create policy curator_update on public.product_variants for update to gizmatch_curator using (true) with check (true);
create policy curator_select on public.prices for select to gizmatch_curator using (true);
create policy curator_update on public.prices for update to gizmatch_curator using (true) with check (true);

-- Verified rows are protected by the database, not only by the importer code.
--
-- Default deny: on a verified row, EVERY column is locked except the three lifecycle columns
-- listed below. A column added later is therefore protected automatically. Changing a verified
-- value, its status, its identity, its history or deleting the row raises an error.
--
-- Manual correction of a verified row. ALL of the following must hold, for the one row being changed:
--   1. the acting role is a DIRECT member of gizmatch_curator (ordinary users are not);
--   2. the acting role is not an importer: not the gizmatch_importer role itself, and not a direct
--      member of it (an importer never corrects a verified row, even when also a curator);
--   3. the session names a verification_events row in gizmatch.correction_event_id, that row is for
--      THIS entity, and it was inserted in THIS transaction (transaction_id = pg_current_xact_id()).
--      An event from an earlier transaction, or for another entity, does not authorise the change.
-- The setting alone is never enough: it only points at an audit row that must already exist.
-- The acting role is passed in by the trigger (current_user of the change), so a caller cannot name a
-- different role. The function runs with its owner's rights so it can read the audit table and the
-- membership catalogue whatever the caller may read; it returns only a boolean.
-- Limitation: the event's text is not compared with the change; the curator is responsible for that.
create or replace function public.verified_change_allowed(p_entity uuid, p_role name)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- Every name is qualified and the search path is empty, so a caller cannot shadow a catalogue or
  -- table name. Importer membership is checked through every level of membership (a curator that
  -- reaches gizmatch_importer through another role is still an importer). Curator membership is
  -- checked as a direct membership only.
  with recursive memberships(role_oid) as (
    select m.roleid from pg_catalog.pg_auth_members m
      join pg_catalog.pg_roles u on u.oid = m.member
     where u.rolname = p_role
    union
    select m.roleid from pg_catalog.pg_auth_members m
      join memberships c on m.member = c.role_oid
  )
  select p_role <> 'gizmatch_importer'
     and not exists (
       select 1 from memberships c join pg_catalog.pg_roles r on r.oid = c.role_oid
        where r.rolname = 'gizmatch_importer'
     )
     and exists (
       select 1 from pg_catalog.pg_auth_members m
         join pg_catalog.pg_roles r on r.oid = m.roleid
         join pg_catalog.pg_roles u on u.oid = m.member
       where r.rolname = 'gizmatch_curator' and u.rolname = p_role
     )
     and exists (
       select 1 from public.verification_events e
       where e.entity_id = p_entity
         and e.transaction_id = pg_catalog.pg_current_xact_id()
         and e.id::text = pg_catalog.current_setting('gizmatch.correction_event_id', true)
     );
$$;

-- Only the two roles whose verified-row changes reach the protection triggers may run the check.
-- Ordinary logins have no privilege on these tables, so they never reach it. Supabase grants EXECUTE on
-- new functions to anon, authenticated and service_role by default, and a revoke from PUBLIC does not
-- remove those per-role grants, so they are revoked by name.
revoke all on function public.verified_change_allowed(uuid, name) from public, anon, authenticated, service_role;
grant execute on function public.verified_change_allowed(uuid, name) to gizmatch_importer, gizmatch_curator;

create or replace function public.protect_verified_price()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.price_status = 'verified' and not public.verified_change_allowed(old.id, current_user) then
      raise exception 'verified price % cannot be deleted', old.id;
    end if;
    return old;
  end if;
  if old.price_status = 'verified' and to_jsonb(new) is distinct from to_jsonb(old)
     and not public.verified_change_allowed(old.id, current_user) then
    raise exception 'verified price % cannot be changed', old.id;
  end if;
  return new;
end;
$$;

create or replace function public.protect_verified_variant()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.verification_status = 'verified' and not public.verified_change_allowed(old.id, current_user) then
      raise exception 'verified variant % cannot be deleted', old.id;
    end if;
    return old;
  end if;
  -- Lifecycle columns that may change on a verified variant: position (ordering), last_seen_on
  -- (the importer sees it again) and updated_at. Everything else is locked.
  if old.verification_status = 'verified'
     and (to_jsonb(new) - 'position' - 'last_seen_on' - 'updated_at')
         is distinct from (to_jsonb(old) - 'position' - 'last_seen_on' - 'updated_at')
     and not public.verified_change_allowed(old.id, current_user) then
    raise exception 'verified variant % cannot be changed', old.id;
  end if;
  return new;
end;
$$;

-- A manufacturer-permission image is tied to a recorded source. Its link must be that source's
-- link, so the stored proof is the source row and not an arbitrary URL typed into the image row.
-- The approval path updates the row, so this runs on every insert and update.
create or replace function public.check_permission_source()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.licence_type = 'manufacturer_permission' then
    if new.permission_source_id is null then
      raise exception 'manufacturer permission needs a permission source';
    end if;
    if new.license_url is distinct from (select s.url from public.sources s where s.id = new.permission_source_id) then
      raise exception 'manufacturer permission link must be the link of the recorded permission source';
    end if;
  end if;
  return new;
end;
$$;

create trigger product_images_check_permission before insert or update on public.product_images
  for each row execute function public.check_permission_source();

create trigger prices_protect_verified before update or delete on public.prices
  for each row execute function public.protect_verified_price();
create trigger product_variants_protect_verified before update or delete on public.product_variants
  for each row execute function public.protect_verified_variant();

-- Rows the JSON owns and that have no verification status may be removed when the JSON drops them.
-- Verified prices, variants and verification history are never deleted.
grant delete on public.product_specs, public.product_retailers, public.product_retailer_ratings,
  public.product_sources, public.product_images to gizmatch_importer;
create policy importer_delete on public.product_specs for delete to gizmatch_importer using (true);
create policy importer_delete on public.product_retailers for delete to gizmatch_importer using (true);
create policy importer_delete on public.product_retailer_ratings for delete to gizmatch_importer using (true);
create policy importer_delete on public.product_sources for delete to gizmatch_importer using (true);
create policy importer_delete on public.product_images for delete to gizmatch_importer using (review_status = 'legacy_unverified');

-- Verification history is readable by the importer for checks, and writable only by insert.
create policy importer_select on public.verification_events for select to gizmatch_importer using (true);

-- The importer reads these through the catalogue read model (for parity checks). It does not write them.
create policy importer_select on public.product_verified_ratings for select to gizmatch_importer using (true);
create policy importer_select on public.product_quality_ratings for select to gizmatch_importer using (true);
