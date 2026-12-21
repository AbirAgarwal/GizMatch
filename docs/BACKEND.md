# GizMatch backend

Supabase Postgres is the source of truth for the product catalogue. Product images live in Supabase Storage. The website stays a Next.js 15 static export on Vercel, and GitHub holds the code.

## How data flows

```
Supabase Postgres (source of truth)
   │  catalog_products view (one JSON document per published product)
   ▼
scripts/catalog/export-snapshot.ts      runs at build time (prebuild), publishable key only
   │
   ▼
src/generated/catalog.snapshot.json     gitignored, rebuilt on every build
   │
   ▼
src/lib/data.ts  →  pages, search, filters, comparison, recommendations (unchanged)
```

The site makes no database call from the browser or at request time. Pages are prerendered from the snapshot, which keeps the static export, SEO and speed exactly as before. A change in the database appears on the website after the next build. Use a Vercel deploy hook to rebuild automatically when data changes.

## Where things live

| Path | Purpose |
|---|---|
| `supabase/migrations/20261221000000_catalog_core.sql` | Tables, constraints, typed spec validation, read-only view, row-level security, grants |
| `supabase/migrations/20261221000100_storage_product_images.sql` | `product-images` bucket and its read-only policy |
| `scripts/catalog/model.ts` | Loads and validates the JSON catalogue; defines the canonical product shape |
| `scripts/catalog/load.ts` | Writes the catalogue in one transaction; refuses to overwrite without `--reconcile` |
| `scripts/catalog/migrate.ts` | Applies migrations in order, recorded in `supabase_migrations.schema_migrations` |
| `scripts/catalog/import.ts` | Importer command: dry run by default, `--apply` for the Supabase project |
| `scripts/catalog/parity.ts` | Field-by-field comparison between the JSON catalogue and the database |
| `scripts/catalog/export-snapshot.ts` | Writes the build-time snapshot from Supabase (or the JSON fallback locally) |
| `scripts/catalog/verify-live.ts` | Checks the live project: parity over the API, refused anonymous writes, storage |
| `src/data/*.json` | Original catalogue. Kept as the migration source and the local fallback. Not deleted. |
| `src/data/legacy-product-images.json` | The 69 existing product images, 3 per product, with their current paths |
| `tests/db/` | Database tests: parity, duplicates, integrity rules, RLS, storage |

## Data model

Every product keeps its public `legacy_id` (the old JSON `id`) and `slug`, so image mappings and URLs do not change.

- **Products and reference data:** `products`, `brands`, `categories`, `retailers`, `sources`.
- **Specifications:** `spec_definitions` (one per category and key, with type, unit and group) and `product_specs`. A spec with every value null means the source recorded it as unknown. A missing row means it was never recorded. Nothing is invented.
- **Prices:** `prices`, one row per product or variant and observation date. Each row has a status: `verified`, `estimated`, `sample` or `unavailable`. The amount is null exactly when the status is `unavailable`. Current catalogue prices are `sample`, because they were never verified.
- **Variants:** `product_variants`.
- **Retailers and ratings:** `product_retailers`, `product_retailer_ratings`, `product_verified_ratings`, `product_quality_ratings`.
- **Sources:** `sources` and `product_sources`, recording what each source covers and when it was checked.
- **Images:** `product_images`. Legacy images keep their public path and are marked `legacy_unverified`, because no licence was ever recorded for them. A new image is stored in Storage and shown only when `approved`, which requires its licence, credit and source to be recorded.

Integrity rules enforced by the database:

- Product IDs, slugs and brand-and-model pairs are unique. Brand and model are compared without case.
- A spec must belong to its product's category and hold its declared type (checked by trigger).
- A price status must match its amount. A verified price needs a source. Only https links are accepted.
- Publication status controls visibility: only `published` products are readable by the public.

## Row-level security

Every table has RLS enabled.

| Role | Can do |
|---|---|
| `anon` (publishable key, the browser and the build) | Read reference data. Read a product and its child rows only while the product is `published`. Read approved or legacy images only. |
| `authenticated` | Same as `anon`. No user accounts exist yet. |
| `service_role` (secret key, importer only) | Bypasses RLS. Used by the importer and storage tests, never by the site. |

The `anon` and `authenticated` roles have no insert, update, delete or truncate privilege at all. The migration also changes default privileges, so tables created later do not grant write access to them by default.

## Storage

Bucket `product-images`:

- public read (anyone with a link can load an object)
- 2 MiB per file
- only `image/webp`, `image/jpeg` and `image/png`
- anonymous uploads, changes and deletes refused by policy

Upload new images with the service role (through the importer or an admin script), after recording their licence. Existing images remain at `/products/...` on the site, so their URLs do not change.

## Environment variables

| Name | Where it is set | Secret? | Used by |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.supabase.local`; Vercel (Production and Preview) | No | Snapshot export, site build, verify |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.supabase.local`; Vercel (Production and Preview) | No (designed for browsers; limited by RLS) | Snapshot export, verify |
| `CATALOG_SOURCE` | Vercel (Production and Preview): `supabase` | No | Chooses `supabase` or `json` in the snapshot step. The build refuses `json` on Vercel. |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.supabase.local` only | **Yes** | Importer, storage test. Never on Vercel. |
| `SUPABASE_DB_URL` | `.env.supabase.local` only | **Yes** (contains the database password) | `npm run catalog:import -- --apply`. Never on Vercel. |

`.env*` is ignored by git, with one exception for the documented example file `.env.supabase.example`. Vercel needs only the three public-facing variables. It does not need the secret key or the database URL, because the build reads through the publishable key.

## Commands

```powershell
npm run catalog:import              # dry run: in-memory Postgres, no network, parity must pass
npm run catalog:import -- --apply   # migrate and load the Supabase project (secrets from .env.supabase.local)
npm run catalog:import -- --apply --reconcile   # required once the database already has products
npm run catalog:export              # write the snapshot now (Supabase if configured, else JSON)
npm run catalog:verify              # live checks: parity over the API, refused writes, storage round trip
npm test                            # all tests, including the database tests
npm run build                       # snapshot, then static export
```

The importer never deletes a product. It runs in one transaction, and parity is checked before commit, so a mismatch rolls the whole load back.

## Verification performed

- The JSON catalogue loads, validates and writes to Postgres. Counts: 34 products, 17 brands, 7 categories, 4 retailers, 443 specification rows (including explicit unknowns), 63 price rows, 81 retailer links, 69 legacy image rows.
- Parity: every product matches the JSON field by field, in the same order. A deliberately planted difference is detected.
- No information is lost: every value in every JSON record is kept, apart from documented defaults (`priceStatus` defaults to `sample`; absent optional fields become null or an empty list).
- Duplicates are refused by id, slug and brand-and-model.
- Integrity rules: price status and amount, verified prices need a source, spec type and category, https links.
- RLS: anonymous users read only published data, cannot write anything, cannot see drafts or pending images. The service role can write drafts.
- Storage: the bucket policy allows anonymous reads and refuses anonymous uploads and deletes.
- Website: the static build was compared with the previous build page by page (111 files). Titles, meta tags, canonical links, JSON-LD, image tags and visible text are identical.

## Known limits and decisions

- **Stack.** The site stays on Next.js. The brief once mentioned Vite; the repository never used it, and a rewrite would discard the static pages, metadata and sitemap.
- **Freshness.** Prices and products update after the next build. Add a Vercel deploy hook to rebuild on change.
- **Legacy images are unlicensed.** The 69 images were already on the site. Their licence was never recorded, so they are labelled `legacy_unverified` in the database and in the snapshot. Each one needs its licence confirmed, then its row can be re-marked `approved` with details.
- **Specifications are secondary sources.** The phone records come from Wikipedia infoboxes and are marked as such. They have not been checked against manufacturer pages.
- **Locations stay in JSON.** They are site configuration, not product catalogue.
- **Questionnaires and recommendation rules stay in code.** They are not catalogue data.
- **The importer owns its rows.** Re-running with `--reconcile` replaces prices, specs, variants, retailers, ratings, sources and legacy images for the products in the JSON. It never deletes products, never touches approved storage images, and makes no change unless parity passes. After cutover, edit data in the database and do not re-run the importer without understanding this.
- **TLS to the database.** The importer connects with certificate verification off, because the Supabase certificate is not in Node's trust store. The connection still uses TLS. Credentials come only from local, git-ignored configuration.

## Adding data after cutover

1. Add or change rows in the database (Table Editor or SQL). Use `publication_status = 'published'` to show a product.
2. For an image: upload to `product-images`, then insert a `product_images` row with `review_status = 'approved'`, its licence, credit and source URL.
3. Rebuild the site (push to `main`, or trigger the deploy hook).
4. Run `npm run catalog:verify` to confirm anonymous access.

## Rollback

- To return the website to the bundled JSON, revert the commit that introduced the Supabase snapshot and push to `main`. The JSON files are unchanged and the previous build path still works. Setting `CATALOG_SOURCE=json` on Vercel does not work: the build refuses JSON there on purpose, so a database outage cannot publish stale data silently.
- The database itself is not dropped by any script. Dropping tables is a manual action and needs your approval.
