-- Product image storage (Supabase Storage). Applied to Supabase projects only.
--
-- Two buckets, separated by review status:
--
--   product-images          PUBLIC. Holds approved objects only. Anyone with an object's
--                           URL can load it (https://<project>.supabase.co/storage/v1/
--                           object/public/product-images/<path>). Public buckets are served
--                           without row-level security, so ONLY approved files may be here.
--
--   product-images-pending  PRIVATE. Holds pending and rejected objects. Not public, and no
--                           storage policy grants access to anon or authenticated. Only the
--                           service role (importer and admin scripts) can read it.
--
-- Anonymous users have no storage policy at all, so they cannot list, upload, replace or
-- delete objects in either bucket. The database constraints on product_images tie each
-- row's review status to the bucket that holds its file.
--
-- Moving an image between the buckets is done by scripts/catalog/images.ts, which keeps the
-- database row and the storage object in step.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']),
  ('product-images-pending', 'product-images-pending', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Remove the read policy an earlier draft created. Without it, anonymous users cannot list
-- the public bucket. Public object URLs still work. Only this project's policy is dropped;
-- policies belonging to other apps in the same Supabase project are not touched.
drop policy if exists "product images are readable" on storage.objects;
