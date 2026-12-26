-- Catalogue administration role (migration 20261228000000).
--
-- The GizMatch Admin web application writes catalogue data through gizmatch_admin, and only through it.
-- The role can:
--   * edit descriptive product fields and publication status, and create products (never delete them);
--   * add product variants and retire them (never delete them);
--   * add, change and remove retailer links for a variant;
--   * add retailers and edit their names and homepages;
--   * append verified prices with a source (never edit or delete a price);
--   * record sources.
-- It cannot touch verified variants or prices (the triggers from migration 20261223000000 refuse these),
-- cannot read or change feedback, analytics or administrator tables, and cannot change roles.
-- Membership of gizmatch_admin must be granted to the login the web app uses. That grant is an
-- operator step, documented in docs/CATALOGUE_ADMIN.md, because this migration cannot know that login.

do $$
begin
  create role gizmatch_admin nologin;
exception when duplicate_object then
  null;
end $$;

grant usage on schema public to gizmatch_admin;

grant select on public.products, public.product_variants, public.variant_listings, public.retailers,
  public.brands, public.categories, public.sources, public.prices, public.product_sources
  to gizmatch_admin;

-- Products: create and edit descriptive fields. No delete. Archiving is a publication status change.
grant insert (legacy_id, slug, brand_id, category_id, name, model, overview, keywords, key_features, pros, cons,
  status, launched_on, announced_on, release_region, popularity_rank, source_name, source_url,
  data_compiled_on, publication_status, catalogue_position, updated_at)
  on public.products to gizmatch_admin;
grant update (name, model, overview, keywords, key_features, pros, cons, status, launched_on, announced_on,
  release_region, popularity_rank, publication_status, updated_at)
  on public.products to gizmatch_admin;

-- Variants: add and change configuration fields, retire. No delete.
grant insert (product_id, position, label, configuration_key, ram_gb, storage_gb, colour, connectivity,
  processor, gpu, case_size_mm, attributes, identity_status, parse_status, verification_status,
  market_code, last_seen_on, updated_at)
  on public.product_variants to gizmatch_admin;
grant update (position, label, configuration_key, ram_gb, storage_gb, colour, connectivity, processor, gpu,
  case_size_mm, attributes, market_code, retired_at, updated_at)
  on public.product_variants to gizmatch_admin;

-- Retailer links, per exact variant. A link is a URL and a check state, never a price.
grant insert (variant_id, retailer_id, product_url, retailer_sku, link_status, checked_on, source_id)
  on public.variant_listings to gizmatch_admin;
grant update (product_url, retailer_sku, link_status, checked_on, source_id)
  on public.variant_listings to gizmatch_admin;
grant delete on public.variant_listings to gizmatch_admin;

-- Prices are append-only for this role: a correction is a new row, and verified rows are protected.
grant insert (product_id, variant_id, retailer_id, region, currency, amount, price_status, observed_on, source_id)
  on public.prices to gizmatch_admin;

-- Sources and retailers.
grant insert (url, title) on public.sources to gizmatch_admin;
grant insert (id, name, homepage), update (name, homepage) on public.retailers to gizmatch_admin;

-- The variant trigger asks verified_change_allowed(); the role must be able to run it.
grant execute on function public.verified_change_allowed(uuid, name) to gizmatch_admin;

-- Row-level policies. Each one states the shape of a row this role may write.
create policy admin_select_products on public.products for select to gizmatch_admin using (true);
create policy admin_insert_products on public.products for insert to gizmatch_admin with check (true);
create policy admin_update_products on public.products for update to gizmatch_admin using (true) with check (true);

create policy admin_select_variants on public.product_variants for select to gizmatch_admin using (true);
create policy admin_insert_variants on public.product_variants for insert to gizmatch_admin
  with check (verification_status = 'unverified' and identity_status = 'partial');
create policy admin_update_variants on public.product_variants for update to gizmatch_admin
  using (verification_status <> 'verified') with check (verification_status <> 'verified');

create policy admin_select_listings on public.variant_listings for select to gizmatch_admin using (true);
create policy admin_insert_listings on public.variant_listings for insert to gizmatch_admin with check (true);
create policy admin_update_listings on public.variant_listings for update to gizmatch_admin using (true) with check (true);
create policy admin_delete_listings on public.variant_listings for delete to gizmatch_admin using (true);

create policy admin_select_prices on public.prices for select to gizmatch_admin using (true);
create policy admin_insert_prices on public.prices for insert to gizmatch_admin
  with check (price_status = 'verified' and source_id is not null and amount is not null);

create policy admin_select_sources on public.sources for select to gizmatch_admin using (true);
create policy admin_insert_sources on public.sources for insert to gizmatch_admin with check (true);

create policy admin_select_retailers on public.retailers for select to gizmatch_admin using (true);
create policy admin_insert_retailers on public.retailers for insert to gizmatch_admin with check (true);
create policy admin_update_retailers on public.retailers for update to gizmatch_admin using (true) with check (true);

create policy admin_select_brands on public.brands for select to gizmatch_admin using (true);
create policy admin_select_categories on public.categories for select to gizmatch_admin using (true);
create policy admin_select_product_sources on public.product_sources for select to gizmatch_admin using (true);
