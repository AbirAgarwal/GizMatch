# Catalogue architecture: migration plan (local, not applied)

Status: migration files written and tested locally on an in-memory Postgres (PGlite). **Nothing has been applied to production.** No production backup, restore, migration or import has been run. Commit and production steps need explicit approval.

## Migrations, in order

| Order | File | Purpose | Changes data? |
|---|---|---|---|
| 1 | `20261221000000_catalog_core.sql` | Already applied | – |
| 2 | `20261221000100_storage_product_images.sql` | Already applied | – |
| 3 | `20261221000200_fix_source_read_policy.sql` | Already applied | – |
| 4 | `20261221000300_brand_retailer_order.sql` | Already applied | – |
| 5 | `20261222000000_archive_pre_2022_products.sql` | Already applied | – |
| 6 | `20261223000000_structured_variants_and_provenance.sql` | Additive schema, importer role, verified-row protection, licence rules, append-only history | Backfills `variants.configuration_key` only (new column) |
| 7 | `20261223000100_public_visibility.sql` | Column-level public access; replaces `catalog_products` | No data change; changes what anonymous users can read |

Dependencies: 7 needs 6. 6 needs 1–5.

## What the database now enforces (migrations 6 and 7)

**Verified rows (DB-level, both `prices` and `product_variants`).**
- A verified variant cannot have `verification_status`, `identity_status`, `label`, `configuration_key`, `ram_gb`, `storage_gb`, `colour`, `connectivity`, `processor`, `gpu`, `case_size_mm`, `attributes`, `retired_at`, `parse_status`, `market_code` or `product_id` changed, and cannot be deleted. Only `position`, `last_seen_on` and `updated_at` may change.
- A verified price cannot have `amount`, `price_status`, `observed_on`, `variant_id`, `retailer_id`, `region` or `source_id` changed, and cannot be deleted.
- Unverified rows may still be changed by the importer.
- A **manual correction** is possible only by a login that is a direct member of `gizmatch_curator` and is not a member of `gizmatch_importer`. The correction must also insert a `verification_events` row for the same entity in the same transaction (the database reads that row's `transaction_id`), and set the transaction setting `gizmatch.correction_event_id` to that row's id. The setting alone is refused, and so is a history row from an earlier transaction or for another entity. The importer role can never pass this check. Known limitation: the database checks that a matching audit row exists, not that its text describes the change (see below).
- An importer is a login with a direct grant of `gizmatch_importer`, or the `gizmatch_importer` role itself. The migration removes the creator's own membership, because PostgreSQL 16+ gives the creating role that membership. Superusers are not treated as importers.

**Licences (DB-level, `product_images`).**
- Each licence type has an official link list (`cc_by`: CC BY 4.0 or 3.0; `cc_by_sa`: CC BY-SA 4.0 or 3.0; `cc0`: CC0 1.0; `public_domain`: Public Domain Mark 1.0 or CC0 1.0). The application (`scripts/catalog/licence.ts`) and the database hold the same list; a test checks they are identical.
- Non-commercial (NC) and no-derivatives (ND) links, and arbitrary https links, are refused.
- `cc_by` must record share-alike as false; `cc_by_sa` must record it as true.
- A `manufacturer_permission` image must name a recorded permission source (`permission_source_id`), its link must be that source's link, and it must not be a Creative Commons link. A trigger checks the link against the source row.

**Public access (migration 7).**
- Anonymous and signed-in readers have no table-level SELECT on `product_variants`, `product_images`, `variant_model_codes`, `variant_listings`, `market_availability` or `spec_facts`.
- `product_variants`: only `id, product_id, position, label` are readable. `retired_at` is private; the public read model hides retired variants through `variant_is_live()`.
- `product_images`: only the public columns are readable (`id`, `product_id`, `position`, storage path and bucket, `public_path`, `alt`, `source_url`, `credit`, `license`, `license_url`, `review_status`), and only for approved, published images. `approved_by`, `licence_type`, `permission_source_id`, `intended_use`, `retrieved_on` and the other licence working fields are not readable. `id` is granted as an opaque key.
- The reviewer column is not readable on any verification table.
- The `catalog_products` view remains `security_invoker`, so the caller's column privileges apply. Retired variants are excluded. Base and variant prices are published only when verified. Only approved images appear. Retailer score and review count are null.
- The supporting verification tables have no public grant. No public consumer exists yet; a future one needs its own migration.

## Data preservation

- No table, row or column is dropped. No product is deleted.
- Existing variant labels are kept for display.
- Variants the JSON later drops are **retired** (`retired_at`), never deleted.
- Prices are history: a new observation date adds a row. Verified prices are never changed by an import.
- `product_specs` is unchanged. `spec_facts` is created but not populated.
- The 69 unlicensed legacy images were **permanently removed** from `public/products/` and from the local archive. They are not published, and no image is shown for those products until one is approved. Earlier commits in git history still contain them; removing them from history is a separate, deliberate step that has not been taken.

## Backup and apply procedure (production)

Supabase's documentation states that the Free plan has **no automatic daily backups and no point-in-time recovery**. Pro includes 7 days of daily backups; PITR is a paid add-on. This plan does not assume paid backups.

An earlier draft of this plan treated `supabase db dump` as a complete backup. That was wrong: nothing verified the dump, and nothing proved it could be restored. The procedure below replaces it. Each step is separate and has its own output.

1. **Create** a plain-format backup of the `public` schema **with data**, using `pg_dump` (`npm run catalog:backup -- create --out-dir <dir>`). The command refuses schema-only or data-only dumps. It writes the dump and a manifest holding the dump's SHA-256 and the row count of each of the 16 catalogue tables. Keep both files outside the repository: they contain catalogue and provenance data.
2. **Validate** the dump against its manifest (`catalog:backup -- validate --manifest <file>`). This checks the byte count and SHA-256; that every required table has a schema definition and exactly one terminated data block; that each block's row count equals the manifest; and that the manifest describes a catalogue (products greater than zero).
3. **Restore-check** into a **scratch** database that is not production (`catalog:backup -- restore-check --manifest <file> --scratch-env <VAR>`). The command refuses a scratch URL that equals or shares a host with `SUPABASE_DB_URL`, and refuses a scratch database that already contains `public.products`. After restoring, it compares row counts for every table and runs six relationship checks, each of which must return zero:
   - variants whose product does not exist
   - prices whose variant belongs to a different product
   - verified prices without a source
   - approved images without a licence
   - images whose variant belongs to a different product
   - product-source links without a source

   It writes a restore record stating whether the target was a scratch database.
4. **Apply** (`npm run catalog:import -- --apply --backup-manifest <file> --restore-record <file> --approved-by <name>`). The apply path checks all three inputs **before it opens any connection**. It refuses unless the dump validates, the restore record matches the dump's SHA-256, the record confirms a scratch target, every table count matches, every relationship check is zero, and an approver name is given. The migrations then run in order, each in its own transaction.
5. **Reconcile** against the JSON after the migrations: dry run first, then `--reconcile` without `--accept-changes`, then `--accept-changes` only for intended changes.

**Not yet automated:** a comparison of the live schema with the migrated schema before apply. The plan intends this step; no code performs it. It must be done by hand, or added, before production.

**Explicit human approval is required** before step 4. The approver's name is recorded in the run output. The gate does not replace that approval; it only refuses to proceed without its inputs.

## Dry run: what it proves

`npm run catalog:import` with no flags runs the migrations and the import on an **in-memory PGlite** database, then repeats the import to check it is idempotent. This shows that the SQL is valid and that the import logic and protections work on that engine. It does **not** prove production compatibility: production is PostgreSQL on Supabase, with its own extensions, roles and existing data. The dry run does not touch production and does not read production.

## Importer concurrency

The importer takes a transaction-scoped advisory lock (`pg_advisory_xact_lock(hashtext('gizmatch:catalogue-import'))`) as the first statement after `begin`, before any read or write. The lock is released on commit or rollback. `tests/db/importer-lock.test.ts` proves the ordering and the release on the in-memory engine. A single in-memory connection cannot wait on a lock, so **that engine does not prove two importers block each other**. A real-PostgreSQL test exists, but it runs only when `TEST_POSTGRES_URL` points to a disposable, empty database. It was not run for this change.

## What can be rolled back

- Migration 7 (view and grants): reversible. Re-grant the previous table-level SELECT and re-create the previous view definition (in migration 20261221000000 and the earlier view migration).
- Migration 6 additive columns and tables: reversible by dropping the new objects, **only if no verified row or history row has been written**. Once `verification_events` has rows, they cannot be deleted by design, so a rollback needs the trigger removed by an administrator first.
- The `configuration_key` backfill: reversible by dropping the column.
- **Cannot be rolled back by a simple SQL step:** any `verification_events` row, any verified price or variant, and any image approval. Restoring them means restoring from the validated backup, which is why steps 1–3 come first.

## Production steps still required (none performed)

1. Approve this plan and the commit.
2. Create, validate and restore-check the backup (steps 1–3 above). Keep the files outside the repository.
3. Give explicit approval for the apply step, with the approver's name.
4. Apply with `catalog:import -- --apply` and the three flags (step 4 above).
5. Create the importer login outside the repository: `create role gizmatch_importer_login login password '<from secret store>' in role gizmatch_importer;`. The password must not be committed or printed. The import then runs with `SUPABASE_DB_URL` pointing at that login, not the owner role.
6. Reconcile as in step 5 above. Verify parity with `scripts/catalog/verify-live.ts`. It is read-only, except that its storage round trip writes one probe object to the live project. That round trip runs only with `--storage-probe`, so a service key in the environment cannot trigger it by accident.

## Known limitations

- The manual-correction check confirms a `verification_events` row for the same entity exists in the same transaction. It does not compare that row's text with the change made, so the audit record is only as accurate as the person writing it.
- `product_images.id` is readable by the public as an opaque key. The approved-image rule limits which rows appear.
- The live `catalog_products` view (before migration 7) still exposes sample prices and legacy image rows to anonymous readers. The exporter filters them, but the API does not, until migration 7 is applied.
- Local `npm run typecheck` and `pretypecheck` regenerate the snapshot; when the local environment file points at Supabase, the snapshot is read from the live view. Set `CATALOG_SOURCE=json` for repository-only builds.
- The `storage.objects` policy discrepancy noted earlier (one count read as 1, later reads as 0) is still unresolved and needs a dashboard check.
- The brand board is kept at `archive/local-reference/GizMatch_Full_Brand_Board.png`, which git ignores. It is not a site asset and is not in `out/`.
- The restore check's `psql` call takes the scratch URL as an argument, which can be visible in the process list on a shared machine.
- Frontend component rendering is verified through type checks, the production build and the pure tests; there is no browser test.

### Further limitations (final pre-commit review)

- The backup manifest and restore record are **unsigned JSON**. The gate binds them to each other, to the dump's checksum, and to the production identity, so a mismatched or edited file is refused. It cannot stop someone who writes a matching set of files on purpose.
- `--approved-by` is a **label recorded in the run output, not authentication**. Anyone who can run the command can type any name.
- The real-PostgreSQL concurrency test (`tests/db/importer-lock.test.ts`) runs only when `TEST_POSTGRES_URL` is set. In the local suite it is skipped; the lock is verified in PGlite only.
- An image approval uploads the file to the public bucket before the database commit. A failed commit removes the public copy. A process crash in the window between the upload and the commit can leave an orphan public file, which the owner should check in the bucket.
- Variant prices follow the product's price status. A variant cannot carry its own verified price while its product's status is not verified.
- A verified variant that the JSON later lists again after it was retired stops the import with a conflict. It is never revived silently.
