-- Runtime catalogue reader (migration 20261228000100).
--
-- The public website reads the catalogue from the database on the server. It does not use a
-- separate privileged login for this. The application switches, for each public read, to the role
-- gizmatch_reader, which has no privileges of its own. It inherits exactly what the anonymous role
-- has, so it sees only what the public sees: published products, verified prices, approved images,
-- live variants and the public columns granted in migration 20261223000100.
--
-- The role is NOLOGIN. The application's database login must be a member of it (operator step, see
-- docs/CATALOGUE_ADMIN.md) so it can run SET ROLE gizmatch_reader. Membership confers no write
-- rights, because anon has none.

do $$
begin
  create role gizmatch_reader nologin;
exception when duplicate_object then
  null;
end $$;

grant anon to gizmatch_reader;
