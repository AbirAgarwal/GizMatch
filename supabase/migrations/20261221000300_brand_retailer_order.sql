-- Keep the display order of brands and retailers.
--
-- The JSON catalogue lists brands and retailers in a deliberate order, and the site shows them
-- in that order. Without a stored position, the database returns them alphabetically, which
-- changes the live pages. The loader sets position from the JSON order.

alter table public.brands add column if not exists position int;
alter table public.retailers add column if not exists position int;
