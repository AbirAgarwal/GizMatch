-- Administrator writes to product specifications.
--
-- The catalogue admin role (gizmatch_admin) may read, add, change and remove specification values for a product.
-- Type and category rules are still enforced by the existing trigger validate_product_spec and by the foreign key
-- on (category_id, spec_key), so the database refuses a value for the wrong category or of the wrong type.
-- Removing a row means "unknown": an unknown value is never stored as a guess.

grant select, insert, update, delete on public.product_specs to gizmatch_admin;

create policy admin_select_product_specs on public.product_specs for select to gizmatch_admin using (true);
create policy admin_insert_product_specs on public.product_specs for insert to gizmatch_admin with check (true);
create policy admin_update_product_specs on public.product_specs for update to gizmatch_admin using (true) with check (true);
create policy admin_delete_product_specs on public.product_specs for delete to gizmatch_admin using (true);

-- The validation trigger runs as the calling role, so the admin role must read the category rules it checks.
-- These are public reference definitions (anon and authenticated already read them), so this adds no exposure.
grant select on public.spec_definitions to gizmatch_admin;
create policy admin_select_spec_definitions on public.spec_definitions for select to gizmatch_admin using (true);
