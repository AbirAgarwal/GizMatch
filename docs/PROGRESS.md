# Progress: catalogue administration (branch feat/fullstack-feedback-admin)

This document records where the database-backed catalogue work stands. It is updated with each commit in this phase.
Nothing here has been deployed. No production migration has been applied, no PR has been opened, and nothing has been merged into `main`.

## Completed in this phase

- **Least-privilege catalogue role.** Migration `20261228000000_catalogue_admin.sql` creates `gizmatch_admin` (NOLOGIN). It can edit descriptive product fields, create products (never delete), add and retire variants (never delete), manage retailer links per variant, append verified prices with a source, and add retailers and sources. It cannot read feedback, analytics, administrator tables or the audit log, and cannot change verified rows.
- **Validation** (`src/lib/catalogue-validation.ts`): launch-window check for publication (on or after 2022-01-01); RAM and storage required for phones, laptops and tablets; https links with no affiliate parameters; dated, sourced prices with at most two decimals.
- **Database operations** (`src/server/catalogue-admin.ts`): listing, detail, product create and edit, variant create, edit and retire, retailer link add, edit and remove, verified price recording, retailer upsert. Every variant and link operation is scoped to its product.
- **Admin API** (all under `src/app/api/admin/catalogue/`): `GET`/`POST` on the collection (list; create product or retailer); `GET`/`PATCH` on `[id]` (detail; edit product); `POST` on `[id]/variants` (add variant); `PATCH` on `[id]/variants/[variantId]` (edit, or retire with `action: "retire"`); `POST`/`PATCH`/`DELETE` on `[id]/listings` (link add, edit, remove); `POST` on `[id]/prices` (record price). Shared guard and safe error mapping are in `src/server/catalogue-api.ts`. Every write is audited and requires a same-origin request and an administrator session.
- **Admin pages**: `/admin/catalogue` (list, create product, save retailer) and `/admin/catalogue/[id]` (edit product; per variant: edit or retire, its own retailer links, verified prices and a price form; add variant). Forms are in `src/components/admin/CatalogueForms.tsx`. Verified variants are shown read-only, because only a curator may change them. The navigation has a Catalogue link.
- **Browser-side data minimisation**: the admin forms receive a server-computed `isVerified` flag and display text instead of the raw internal status.
- **Tests**: `tests/db/catalogue-admin.test.ts` (25 tests against the real 31-product catalogue, as the catalogue role, including refusals) and `tests/api/catalogue-routes.test.ts` (401 without a session on every write route, 403 for cross-origin writes, 404 for malformed identifiers).

## Verification run on this phase

- `npx tsc --noEmit`: passes.
- `npx vitest run`: 30 files, 534 tests passed, 1 skipped (the PostgreSQL test that needs `TEST_POSTGRES_URL`).
- `npm run build`: passes; postbuild check reports 369 files, no forbidden material.

NOT yet tested: the admin pages in a browser against a running database; any write against a live Supabase project (none attempted, by design).

## Database changes

- Added: `supabase/migrations/20261228000000_catalogue_admin.sql` (role, grants, policies). Applied only to the in-memory test database. **Not applied to production.**
- No existing migration was edited.

## Remaining work (not finished)

1. **Public catalogue still reads the JSON snapshot.** The public site is built from `src/generated/catalog.snapshot.json`, exported from Supabase at build time. Administrator changes reach the public site only after a new export and rebuild. Switching pages to read the database at runtime is an architecture decision (hosting cost, caching, and re-proving the verified-data rules on live reads). It is not implemented.
2. **Customer features not started in this phase**: search suggestions, sorting, exact-variant selection on product pages, comparison, wishlist changes, category questionnaire and recommendation engine changes.
3. **Analytics trend reporting** beyond the earlier date comparison.
4. **Catalogue expansion**: no products added. Any addition needs a verified source and verification date, and needs web research that has not been done.
5. **Product image, attribution and review-source admin editors**: not built. The database tables exist.
6. **Legal, privacy, SEO, responsive and accessibility review**: not completed in this phase.

## Operator steps (cannot be done from this repository)

- Grant the application's database login membership of `gizmatch_admin`. The migration cannot know that login. See `docs/CATALOGUE_ADMIN.md`.
- Review and approve the migration before any production application.

## Latest commit

Recorded in the git history at the time of this commit; see `git log -1` on `feat/fullstack-feedback-admin`.

## Exact next task

Build the `/admin/catalogue` list page and the `/admin/catalogue/[id]` edit page, with API routes for product edit, variant add/edit/retire, retailer link actions and price recording. Each route delegates to the functions already in `src/server/catalogue-admin.ts` and is covered by the same tests.
