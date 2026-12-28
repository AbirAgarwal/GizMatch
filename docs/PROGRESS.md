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

## Public catalogue reader (commit 724151d)

- Migration `20261228100`: role `gizmatch_reader` (NOLOGIN) inherits only the anonymous role. Public reads switch to it with SET ROLE.
- `src/server/public-catalogue.ts`: loads products from `catalog_products` and brands, categories and retailers, maps them to the existing shapes, and runs the snapshot safety checks (moved to `src/lib/catalog-snapshot.ts`).
- `src/server/public-catalogue-cache.ts`: cached read (5 minutes, tag `catalogue`), falls back to the bundled snapshot when the database is unavailable. Failed reads are not cached.
- `src/server/catalogue-revalidate.ts`: called by every catalogue write handler to clear the cache.
- Tests: `tests/db/public-reader.test.ts` (11 tests). The reader sees all 31 products matching the snapshot; it is refused admin, feedback, analytics and internal columns and all writes; drafts, unverified prices, retired variants and unapproved images stay hidden.

NOT yet done: the public pages and components still read the bundled snapshot through `src/lib/data.ts`. Wiring them to the database is the next step. Operator step: the application login must be a member of `gizmatch_reader` before runtime reads work in production; until then the site uses the bundled snapshot.

## Public site wired to the database-backed catalogue (commit 8553121)

- The root layout loads the public catalogue (database through the reader role, bundled snapshot as fallback) and makes it the active catalogue. A client `CatalogueProvider` passes the same data to client components.
- Pages and helpers read the active catalogue through `getProducts()`, `getCategories()`, `getBrands()`, `getRetailers()` in `src/lib/data.ts`. The search index is rebuilt when the catalogue changes. Metadata-producing pages and the sitemap load the catalogue themselves.
- Pages revalidate every five minutes. A published administrator change clears the cache.
- Verified: typecheck; 545 tests (1 skipped, the PostgreSQL test); production build; running the built server locally, every public route returns 200 (unknown product returns 404), and the homepage lists the 31 existing products with their specifications.
- Not verified here: the database path itself on the live site (no database is configured in this environment, so the bundled fallback was served). The operator must make the application login a member of `gizmatch_reader` before runtime reads work.

## Not yet done

- Catalogue expansion beyond the existing 31 products. No new products have been researched or added.
- Product images. The catalogue has none, so every card uses the text fallback. No images have been sourced, licence-checked or converted to WebP.
- Browser checks of search, filters, comparison, wishlist, questionnaire and variant selection beyond route status codes.
- Analytics event verification in a running browser session.

## Catalogue expansion and images: blocked on verified sources (this execution)

No products were added in this execution. Attempts to read official manufacturer pages failed:
- Sony India WH-1000XM5 page: HTTP 403.
- Logitech MX Master 3S page: HTTP 404 (the URL used may be wrong).
- Valve Steam Deck page: fetched, but the specifications are loaded by script and were not in the returned HTML.
- Google Pixel 8a specification page: HTTP 200 with no readable body (script-rendered).

Search-engine results give press coverage, which is not enough to import a product, and the press reports disagreed on at least one launch date.

Image work was not started for the same reason: no product had a verified source to attach an image to. Wikimedia Commons was reachable (HTTP 200), and the sharp library is already installed for WebP conversion.

Repository note: the JSON source drops images (scripts/catalog/model.ts toCanonicalProduct), so repository-stored images need an explicit registry and a rule for the database path. That design is not implemented.

Existing data to review: the source line of the existing audio records says the values are "compiled, not yet checked against the product page". Records include a starting price, retailer ratings and review counts. These need checking against dated sources before they stay on the public site.

Next step: obtain pages that can be read (a pasted page text, a different manufacturer URL, or the Google Store or Sony product pages opened in a browser), then import one verified product per category with its images.

## Repository image registry and existing-record audit (this batch)

What changed:
- Repository images: WebP files in public/catalogue-images/, described in src/data/product-images.json (product, file, alt, source URL, creator, licence, licence URL, attribution, retrieval and verification dates). The licence is read from Wikimedia Commons metadata for each file by scripts/catalog/images/import-commons.ts, which accepts only CC BY, CC BY-SA, CC0 and public domain, and refuses anything else before downloading.
- Precedence (src/lib/repo-images.ts, applied in src/server/public-catalogue-cache.ts): approved database images win; repository images are used for a product with none; otherwise the text fallback shows. Unapproved database images are removed before this step.
- The output guard (scripts/catalog/static-output.ts) now refuses an image unless it is in the registry. The build check also validates every registry record against the catalogue and the files on disk.
- Tests: tests/repo-images.test.ts (16 tests: validator refusals, precedence, real files are WebP) and two allowlist tests in tests/static-output.test.ts.

Current coverage: 1 WebP image (apple-iphone-16-ultramarine.webp, CC BY-SA 4.0, creator recorded). 30 of 31 products use the text fallback. The image is a photo of the iPhone 16 in the Ultramarine finish; no variant is tied to it.

Existing-record audit (31 products):
- Starting prices: all 23 records in the seven product files carry a starting price whose price status is not verified. The public site does not show them ("Price not verified"); the public filter removes any price that is not verified.
- Retailer scores: 12 records carry a retailer score and a last-verified date that could not be confirmed. Scores and review counts are removed from public output; the guard refuses them.
- Retailer product links: present in the records, not individually checked against the retailer pages.
- Not yet done: removing the unverified price and rating fields from the data itself. This needs a source for each value, so it is left as a data task.

Not done in this batch:
- No new products were added. Official manufacturer pages were blocked, and the secondary sources researched (encyclopedia articles and search snippets) were not enough for an exact-variant record. The three phones (Pixel 8a, Galaxy S24, Nothing Phone (2a)) are still unimported.
- Images for the other 30 products: no suitable accepted-licence photo has been imported yet.
- Browser checks of search, filters, comparison, wishlist, questionnaire and mobile layout beyond the product page and homepage.

## Data cleanup, image licence review and customer checks (this batch)

Data cleanup (source files in src/data/products):
- 23 starting prices with no verified status were set to null, with priceStatus "unavailable". Variant prices in those records were set to null as well.
- 12 retailer entries were removed. Each carried a score, a review count, a last-verified date and a product-page URL that could not be confirmed. Retailer links now fall back to a search link, which does not claim a particular listing.
- The validator now accepts a null variant price only when the product's price status is unavailable. Any price that is present must still be valid.
- Public output is unchanged: the public projection and the output guard already hid these values.

Image licence review (the iPhone 16 image, removed):
- Source: Wikimedia Commons, File:About_iPhone_16_Ultramarine.jpg. Creator: メイド理世 (credited as "Own work"). Licence: CC BY-SA 4.0. Commons states attribution is required.
- Resizing and re-encoding to WebP is an adaptation, so share-alike would apply to each published copy.
- The site did not display any credit, licence or source for product images, so the attribution condition was not met.
- Outcome: the file and its record were removed. Share-alike licences are refused by the registry (lib/repo-images.ts). The product gallery now shows the photographer, licence and source under any image that has them. No image is currently registered, so this caption is not yet exercised on a live image.
- Coverage: 0 repository images. All 31 products use the text fallback.

Customer-facing checks (browser, desktop unless stated):
- Search: suggestions appear as you type; results page lists matches; the verified-rating filter gives a clear empty state; reset clears it; sorting changes the order.
- Comparison: adding two products works; the compare page shows differences.
  - Fixed: a "Best value on price" badge appeared on the first product when no price was verified.
  - Fixed: when two products tied on a value, only the first was marked "Best". Ties now mark neither.
- Wishlist: saving a product updates the button; the item still shows after a fresh page load.
- Questionnaire: all eight questions can be answered, skipped where optional, and changed.
- Recommendations: fixed. Previously, every budget returned "No matches", because budget matching needs verified prices and none exist. The budget is now not applied in that case, and the result says so. Three matches are returned with reasons.
- Variant selection (product page): fixed. Variants were a display list with no selection and no variant-specific retailer link. They are now selectable. The selected variant's retailer links search for that variant.
  - Fixed: the search text repeated the model (for example "Google Pixel 9 Pixel 9 ..."). It no longer does.
- Mobile (375 px): product page header, search, breadcrumb and price card lay out correctly.

Known open issues (not fixed in this batch):
- Matching ranks products that fall outside the stated screen-size preference, and the first result can be one of them (it lists this as a weakness). The scoring weights need review.
- The compare tray truncates product names on mobile.
- Analytics writes return 503 in this environment because no database is configured. This is expected locally.
- Not browser-tested: category-page filters, removing a product from comparison, related products, dark mode, retailer link destinations (not opened, to avoid external visits).

Catalogue expansion: not done in this batch. The Pixel 8a, Galaxy S24 and Nothing Phone (2a) are still not imported. Their exact variants and specifications could not be verified from accessible sources in this session.

Verification (this batch): typecheck passes; 33 test files, 570 tests passed, 1 skipped (the PostgreSQL lock test, which needs a database URL); clean production build passes the output check with 369 files and no forbidden material.

## Customer bug fixes, phone additions and attribution test (this batch)

Recommendations:
- A stated screen-size preference is now an eligibility rule, not a weighted score. A phone outside the size range is excluded, and so is one whose size is not in the data. Previously such a phone could be ranked first.
- The result says how many products were left out and why. If none match, the result refuses with a clear message.
- Tests: tests/recommend-constraints.test.ts (7 tests).

Comparison tray (mobile): product names wrap onto further lines instead of being truncated or scrolled out of view. Removing a product was browser-tested (3 to 2).

Product gallery: the attribution caption (photographer, licence link, source link) was missing from the component. It is now rendered under the main image when a credit or licence is recorded. It is tested with a fixture (tests/product-gallery-attribution.test.ts). No image is published as part of this test.

Catalogue additions (published catalogue: 31 to 33 products):
- Galaxy S24 (existing record, updated). Source: Wikipedia, checked 2026-12-28. Announced 17 Jan 2024, released 31 Jan 2024. Display 6.2 in, 120 Hz. Chip depends on region (Snapdragon 8 Gen 3 or Exynos 2400). Variants: 8 GB / 128 GB and 8 GB / 256 GB. Conflict: the article gives 512 GB for the S24 in its memory table but not in its infobox, so 512 GB is not listed. Weight 168 g conflicts with 162 g in the lineup table; 168 g is used. Battery 4000 mAh, 25 W.
- Google Pixel 8a (new). Source: Wikipedia, checked 2026-12-28. Announced 7 May 2024, released 14 May 2024. Tensor G3, 6.1 in OLED, 8 GB, 128 or 256 GB, 18 W, IP67. The battery is not stored: the only figure found (4492 mAh) is unsourced in the article, and another search result gave 4404 mAh. Google's official spec page (store.google.com) is script-only, so it could not be read.
- Nothing Phone (2a) (new). Source: Wikipedia, checked 2026-12-28. Announced 5 Mar 2024, released 12 Mar 2024. Dimensity 7200 Pro, 6.7 in AMOLED, 120 Hz, 5000 mAh, 45 W. Variants: 8 GB / 128 GB, 8 GB / 256 GB, 12 GB / 256 GB. The Phone (2a) Plus is a different product and is not included.
- All three have null prices (status unavailable) and link to the four existing retailers as search links only.

Tests updated for the new count (33 published, 36 total including three archived): launch-eligibility, public-reader, rls-storage.

Build note: the production build reads the published catalogue from Supabase when CATALOG_SOURCE is not set. The live Supabase project still has 31 products, so these three products appear on the public site only after an import into the production database. That import has not been run and needs approval. Local verification was done with CATALOG_SOURCE=json.

Browser checks (local production build with the JSON catalogue, desktop):
- The three new product pages return 200 and show "Price not verified" with variants and search links.
- Dark mode toggles.
- Comparison removal: 3 to 2 products.
- Brand filter on /smartphones: 16 to 4 Samsung products.
- Not done in this batch: related-product behaviour beyond the heading check, retailer destinations (not opened), mobile tray visual check after the wrap change.

Not done in this batch:
- Laptops, tablets, smartwatches, headphones/earbuds, and gaming/peripherals: not researched. No new products in those categories.
- Product images: no suitable CC0, public-domain or CC BY image was searched for or verified. Image count is 0.

## Phone source cross-checks, tablet/laptop attempt, images (this batch)

Phone records (published catalogue remains 33 products in JSON; production still 31 until an approved import):
- Nothing Phone (2a): cross-checked against Notebookcheck (independent review, partly read verbatim) and Beebom (spec database). Confirmed: 6.7 in AMOLED, 120 Hz, 5000 mAh, 45 W wired, 190 g, 161.74 x 76.32 x 8.55 mm, no wireless charging (Beebom). Variants: 8 GB / 128 GB (Notebookcheck and Beebom) and 12 GB / 256 GB (Notebookcheck only). 8 GB / 256 GB is removed: Wikipedia listed it, and neither independent source does. Conflicts: chipset named "Dimensity 7200 Pro" (Wikipedia, Beebom) and "Dimensity 7200" (Notebookcheck); launch 5 Mar (Beebom) and release 12 Mar (Wikipedia), with Beebom also giving availability 6 Mar.
- Galaxy S24: cross-check NOT completed. Android Authority returned 403; the TechRadar page returned only navigation. Values remain Wikipedia-only, and the record says so.
- Pixel 8a: cross-check NOT completed. TechRadar returned only navigation; GSMArena redirected to a bot gate. Values remain Wikipedia-only; battery stays null.

Laptops and tablets: none added.
- Pixel Tablet: Beebom and Notebookcheck URLs returned 404 or "page not found". Google's store spec page is script-only. A search snippet gave Tensor G2, 8 GB, 128/256 GB, 27 Wh, but no fetched page supports it.
- Galaxy Tab S9 FE: Beebom 404; Notebookcheck "page not found".
- Laptop search returned roundups and retailer listings (not spec databases). No laptop was verified from an independent source.

Images: no suitable CC0, public-domain or CC BY image was found. A Commons search returned no matching file. The registry remains empty and the text fallback is shown.

Customer tests (local production build, JSON catalogue):
- Nothing 2a page: two variants, each with retailer search links (search only, no listings).
- Similar products: all linked product pages return 200.
- Earlier batch checks still stand: compare removal, brand filter, dark mode, three new product pages.

Production import plan (NOT executed; needs approval):
1. Confirm the current production catalogue is the 31 products in the database (read-only query).
2. Run the catalogue validator against the JSON (33 products) locally.
3. Import with the existing importer in dry-run mode first, and review the diff: 2 new products (Pixel 8a, Nothing Phone (2a)) plus the S24 record and the Nothing 2a variant change.
4. Only after approval: run the non-dry-run import against production, then confirm the public view lists 33 products and the archived count is unchanged.
No migration is required; the new records use existing columns.

## Catalogue batch 3: OnePlus, Realme, Vivo (this batch)

Catalogue: 36 products in JSON (33 before). Added: OnePlus 12R, Realme 12 Pro 5G, Vivo V30 5G. Brands added: Realme, Vivo (origin "International", the only non-Indian value the database allows).

Sources: Beebom spec database only (gadgets.beebom.com, checked 2026-12-28). Each record names that single source. No independent cross-check was completed for these three, so they are not fully verified. Exact variants: only the 8 GB / 128 GB configuration listed by Beebom. Realme's 12 GB variant is mentioned in a Beebom timeline, but no storage pairing is given, so it is not added. Prices are null.

Blocked sources this batch (recorded so they are not retried):
- Beebom tablet pages (iPad 10th gen, OnePlus Pad, Xiaomi Pad 6, Redmi Pad SE): 404.
- Beebom Redmi Note 13 Pro 5G: 404.
- Notebookcheck laptop pages (MacBook Air 15 M3, IdeaPad Slim 5 Ryzen AI 7 350, Vivobook S 16 OLED): 404 or "page not found".

Not done in this batch: laptops, tablets, wearables, audio, gaming, other electronics (no products added); images (none found; registry empty); customer re-test of the expanded catalogue; production import dry-run.

Test results: typecheck passes; full suite 35 files, 580 passed, 1 skipped; clean build with CATALOG_SOURCE=json passes its output check (384 files).

Production: the live Supabase catalogue still has 31 products. The 3 new products and 2 brands exist only in JSON. No production import has been run.

## Verification run on this phase

- `npx tsc --noEmit`: passes.
- `npx vitest run`: 30 files, 534 tests passed, 1 skipped (the PostgreSQL test that needs `TEST_POSTGRES_URL`).
- `npm run build`: passes; postbuild check reports 369 files, no forbidden material.

NOT yet tested: the admin pages in a browser against a running database; any write against a live Supabase project (none attempted, by design).

## Database changes

- Added: `supabase/migrations/20261228000000_catalogue_admin.sql` (role, grants, policies). Applied only to the in-memory test database. **Not applied to production.**
- No existing migration was edited.

## Remaining work (not finished)

1. **Public catalogue wiring (reader exists, pages not yet switched).** The public site is built from `src/generated/catalog.snapshot.json`, exported from Supabase at build time. Administrator changes reach the public site only after a new export and rebuild. Switching pages to read the database at runtime is an architecture decision (hosting cost, caching, and re-proving the verified-data rules on live reads). It is not implemented.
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
