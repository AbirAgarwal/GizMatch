# Progress: catalogue administration (branch feat/fullstack-feedback-admin)

This document records where the database-backed catalogue work stands. It is updated with each commit in this phase.
Nothing here has been deployed. No production migration has been applied, no PR has been opened, and nothing has been merged into `main`.

## Completed in this phase

- **Least-privilege catalogue role.** Migration `20261228000000_catalogue_admin.sql` creates `gizmatch_admin` (NOLOGIN). It can edit descriptive product fields, create products (never delete), add and retire variants (never delete), manage retailer links per variant, append verified prices with a source, and add retailers and sources. It cannot read feedback, analytics or administrator tables, cannot read or change the audit log, and cannot change verified rows. Row-level security policies state the allowed row shapes.
- **Validation** (`src/lib/catalogue-validation.ts`). Pure rules for products, exact variants, retailer links and prices. Launch-window check for publication (on or after 2022-01-01). RAM and storage are required for smartphones, laptops and tablets. Links must be https and carry no affiliate or referral parameters. Prices need a real observed date (not in the future), a named https source, and at most two decimal places.
- **Database operations** (`src/server/catalogue-admin.ts`). Listing, detail, product create and edit, variant create, edit and retire, retailer link add, edit and delete, verified price recording, and retailer upsert. Every variant and link operation is scoped to its product. A price can only name a retailer that has a link for that exact variant. Database errors are translated to safe messages.
- **Admin API** (`src/app/api/admin/catalogue/route.ts`). `GET` lists products. `POST` creates a product or retailer. Requires an admin session and a same-origin request. Each write is audited.
- **Tests.** `tests/db/catalogue-admin.test.ts` (25 tests across the catalogue role and the validators) loads the real 31-product catalogue through the importer and checks that every product and variant survives. It then performs each operation as `gizmatch_admin` and asserts the refusals.

## Verification run on this phase

- `npx tsc --noEmit`: passes.
- `npx vitest run`: 29 files, 529 tests passed, 1 skipped (the PostgreSQL test that needs `TEST_POSTGRES_URL`).
- `npm run build`: passes. Output includes `/api/admin/catalogue`. Postbuild check: 340 files, no forbidden material.

## Database changes

- Added: `supabase/migrations/20261228000000_catalogue_admin.sql` (role, grants, policies). Applied only to the in-memory test database. **Not applied to production.**
- No existing migration was edited.

## Remaining work (not started or not finished)

1. **Admin catalogue pages.** `/admin/catalogue` (list) and `/admin/catalogue/[id]` (edit) are not built. The API covers create and list only.
2. **Remaining admin API actions.** Product edit, variant add/edit/retire, retailer link add/edit/delete, and price recording still need HTTP routes. The database functions for them exist and are tested.
3. **Public site reads the JSON snapshot.** Pages still use `src/generated/catalog.snapshot.json`. Edits made in the admin will not appear publicly until the public site reads the database.
4. **Customer features.** Search suggestions, sorting, exact-variant selection on product pages, comparison, wishlist, category questionnaire and recommendation changes are not in this phase.
5. **Analytics.** Trend and date-comparison reporting is not built. The events in the earlier phase are in place.
6. **Catalogue expansion.** No products have been added. Any addition needs a verified source and verification date.
7. **Legal, privacy and SEO completion.** Legal pages exist; a full review pass is not done.

## Operator steps (cannot be done from this repository)

- Grant the application's database login membership of `gizmatch_admin`. The migration cannot know that login. See `docs/CATALOGUE_ADMIN.md`.
- Review and approve the migration before any production application.

## Latest commit

Recorded in the git history at the time of this commit; see `git log -1` on `feat/fullstack-feedback-admin`.

## Exact next task

Build the `/admin/catalogue` list page and the `/admin/catalogue/[id]` edit page, with API routes for product edit, variant add/edit/retire, retailer link actions and price recording. Each route delegates to the functions already in `src/server/catalogue-admin.ts` and is covered by the same tests.
