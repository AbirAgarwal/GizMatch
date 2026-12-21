-- Product image storage (Supabase Storage). Applied to Supabase projects only.
--
-- Bucket "product-images" is public-read: the website loads approved images from
-- https://<project>.supabase.co/storage/v1/object/public/product-images/<path>.
-- Uploads, replacements and deletions are not granted to anon or authenticated; they
-- are made with the service role from the importer or an admin script.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  2097152,  -- 2 MiB per file
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "product images are readable" on storage.objects;
create policy "product images are readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');
