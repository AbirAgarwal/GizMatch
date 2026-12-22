-- GizMatch lists only products officially launched in 2022 or later.
--
-- Archives the products whose official launch dates were confirmed before 1 January 2022.
-- Rows are archived, never deleted. Shared brands, retailers, categories, sources and every
-- product's variants, prices, specs and images are left untouched.
--
-- The guard fails the migration if any listed product that exists was not archived (for
-- example a slug whose launch date is 2022 or later, or one that is already archived). On an
-- empty database, where none of the listed products exist yet, it passes.

do $$
declare
  existing int;
  archived int;
begin
  select count(*) into existing
    from public.products
   where slug in ('samsung-galaxy-s21', 'microsoft-xbox-series-s-512', 'nintendo-switch-oled');

  update public.products
     set publication_status = 'archived'
   where slug in ('samsung-galaxy-s21', 'microsoft-xbox-series-s-512', 'nintendo-switch-oled')
     and launched_on < date '2022-01-01'
     and publication_status = 'published';

  get diagnostics archived = row_count;
  if archived <> existing then
    raise exception 'archive 2022 rule: % listed products exist but % were archived', existing, archived;
  end if;
end $$;
