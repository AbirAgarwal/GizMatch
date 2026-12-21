-- Fix the anonymous read policy on sources.
--
-- The policy in 20261221000000_catalog_core.sql compared ps.source_id with an unqualified "id".
-- Inside that subquery the unqualified name resolves to products.id (the joined table), not to
-- sources.id, so the policy never matched. Anonymous users could not see any source, and the
-- public catalog_products view returned empty "sources" arrays. Found by live verification.
--
-- This migration replaces the policy with one that names the sources table explicitly.
-- Rule unchanged: a source is readable only when it supports a published product.

drop policy if exists source_read on public.sources;

create policy source_read on public.sources for select to anon, authenticated
  using (exists (select 1 from public.product_sources ps
                 join public.products p on p.id = ps.product_id
                 where ps.source_id = sources.id and p.publication_status = 'published'));
