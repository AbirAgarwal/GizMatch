/**
 * Logical backup checks for the catalogue. Pure functions, no network, no database writes.
 *
 * The workflow is four separate steps. Each one produces a file the next step checks:
 *
 *   1. create   pg_dump (plain SQL, schema AND data) plus a manifest of row counts and the dump's
 *               SHA-256. Run by backup-cli.ts against the database named in SUPABASE_DB_URL.
 *   2. validate Checks the dump file against its manifest: non-empty, every expected table has its
 *               CREATE TABLE and a COPY data block, and every COPY block has the row count the
 *               manifest recorded. A table definition alone does not count as a backup.
 *   3. restore  The dump is restored into a SEPARATE scratch PostgreSQL instance (never the
 *               configured production database), then row counts and relationship checks are run
 *               there. The result is written to a restore record.
 *   4. gate     The import's --apply path refuses to run unless the manifest validates against the
 *               dump and a passing restore record matches the manifest exactly.
 *
 * Nothing here proves a backup is restorable by itself. Only step 3, run against a scratch database,
 * shows that. The Supabase Free plan has no automatic backup or point-in-time recovery, so the
 * manual dump is the only backup unless the owner provides another one.
 */
import { createHash } from "node:crypto";

export const MANIFEST_FORMAT = "gizmatch-logical-backup-v1";
export const RESTORE_FORMAT = "gizmatch-restore-check-v1";

/** Every table the catalogue depends on. A dump missing any of these is rejected. */
export const REQUIRED_TABLES = [
  "brands",
  "categories",
  "retailers",
  "sources",
  "products",
  "product_variants",
  "prices",
  "product_specs",
  "spec_definitions",
  "product_retailers",
  "product_retailer_ratings",
  "product_sources",
  "product_images",
  "product_verified_ratings",
  "product_quality_ratings",
  "verification_events",
] as const;

export interface BackupManifest {
  format: typeof MANIFEST_FORMAT;
  createdAt: string;
  /** Dump file name, relative to the manifest's folder. */
  dumpFile: string;
  dumpSha256: string;
  dumpBytes: number;
  /** Row count per table at the moment of the dump. Must list every REQUIRED_TABLES entry. */
  rowCounts: Record<string, number>;
  /** Host and database name the dump was taken from. No credentials. The apply step compares these. */
  sourceHost: string;
  sourceDatabase: string;
}

/** A database identity without credentials: the host name and the database name. */
export interface DbIdentity {
  host: string;
  database: string;
}

/** Host and database name of a connection URL. Returns null when the URL cannot be parsed. */
export function dbIdentity(connectionString: string | undefined): DbIdentity | null {
  if (!connectionString) return null;
  try {
    const u = new URL(connectionString);
    const database = decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres";
    return { host: u.hostname.toLowerCase(), database };
  } catch {
    return null;
  }
}

export interface RestoreRecord {
  format: typeof RESTORE_FORMAT;
  dumpSha256: string;
  /** Row counts observed in the scratch database after the restore. */
  rowCounts: Record<string, number>;
  /** Each value must be 0. A non-zero value is a broken relationship in the restored data. */
  relationshipChecks: Record<string, number>;
  /** SHA-256 of the manifest file itself. Binds this record to one manifest, not just to one dump. */
  manifestSha256: string;
  /** When the restore check ran. Must not be earlier than the manifest's creation time. */
  checkedAt: string;
  /** The scratch database the dump was restored into (host and name only, no credentials). */
  scratchHost: string;
  scratchDatabase: string;
  /** The production identity the restore check compared against. Null if it could not be read. */
  productionHost: string | null;
  productionDatabase: string | null;
  /**
   * True only when the restore check had a production identity to compare with AND the scratch
   * host differs from it. A record written without that comparison is refused by the gate.
   */
  scratchIsNotProduction: boolean;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Checks the shape of a manifest. Returns the problems; an empty list means it is well formed. */
export function validateManifestShape(manifest: unknown): string[] {
  const problems: string[] = [];
  const m = manifest as Partial<BackupManifest> | null;
  if (!m || typeof m !== "object") return ["manifest is not an object"];
  if (m.format !== MANIFEST_FORMAT) problems.push(`manifest format must be ${MANIFEST_FORMAT}`);
  if (typeof m.dumpSha256 !== "string" || !/^[0-9a-f]{64}$/.test(m.dumpSha256)) problems.push("dumpSha256 is missing or not a SHA-256 value");
  if (typeof m.dumpFile !== "string" || !m.dumpFile.trim()) problems.push("dumpFile is missing");
  if (typeof m.dumpBytes !== "number" || !Number.isInteger(m.dumpBytes) || m.dumpBytes <= 0) problems.push("dumpBytes must be a positive integer");
  if (typeof m.sourceHost !== "string" || !m.sourceHost.trim()) problems.push("sourceHost is missing: the backup does not say which database it came from");
  if (typeof m.sourceDatabase !== "string" || !m.sourceDatabase.trim()) problems.push("sourceDatabase is missing");
  if (typeof m.createdAt !== "string" || Number.isNaN(Date.parse(m.createdAt))) problems.push("createdAt is missing or not a date");
  if (!m.rowCounts || typeof m.rowCounts !== "object") {
    problems.push("rowCounts is missing");
  } else {
    for (const table of REQUIRED_TABLES) {
      const n = m.rowCounts[table];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0) problems.push(`rowCounts is missing ${table}`);
    }
    // products cannot be zero in a catalogue backup: an empty products table means the wrong database.
    if (typeof m.rowCounts.products === "number" && m.rowCounts.products === 0) {
      problems.push("rowCounts.products is 0: this is not a catalogue backup");
    }
  }
  return problems;
}

/**
 * Checks a dump file against its manifest. Returns the problems; empty means the dump contains
 * the schema and the data the manifest describes.
 */
export function validateDump(dump: Uint8Array, manifest: BackupManifest): string[] {
  const problems: string[] = [];
  if (dump.length === 0) return ["dump file is empty"];
  if (dump.length !== manifest.dumpBytes) problems.push(`dump is ${dump.length} bytes; manifest says ${manifest.dumpBytes}`);
  if (sha256Hex(dump) !== manifest.dumpSha256) problems.push("dump SHA-256 does not match the manifest");

  const text = Buffer.from(dump).toString("utf8");
  const lines = text.split(/\r?\n/);

  for (const table of REQUIRED_TABLES) {
    if (!lines.some((l) => l.startsWith(`CREATE TABLE public.${table} (`))) {
      problems.push(`schema for ${table} is missing from the dump`);
    }

    const headers = lines
      .map((l, i) => ({ l, i }))
      .filter(({ l }) => l.startsWith(`COPY public.${table} (`) && l.endsWith("FROM stdin;"));
    if (headers.length !== 1) {
      problems.push(`expected one data block for ${table}, found ${headers.length}`);
      continue;
    }
    let rows = 0;
    let terminated = false;
    for (let i = headers[0].i + 1; i < lines.length; i++) {
      if (lines[i] === "\\.") {
        terminated = true;
        break;
      }
      // Another statement starting before this block's terminator means the block was cut short.
      // Without this check, the next table's terminator would be taken as this block's end.
      if (/^(COPY public\.|CREATE TABLE public\.)/.test(lines[i])) break;
      rows++;
    }
    if (!terminated) {
      problems.push(`data block for ${table} is not terminated`);
    } else if (rows !== manifest.rowCounts[table]) {
      problems.push(`${table}: dump holds ${rows} rows; manifest recorded ${manifest.rowCounts[table]}`);
    }
  }
  return problems;
}

/** Relationship checks run in the scratch database after a restore. Each query returns a count that must be 0. */
export const RELATIONSHIP_CHECKS: Record<string, string> = {
  variants_without_product:
    "select count(*)::int as n from public.product_variants v where not exists (select 1 from public.products p where p.id = v.product_id)",
  prices_variant_from_other_product:
    "select count(*)::int as n from public.prices pr join public.product_variants v on v.id = pr.variant_id where v.product_id <> pr.product_id",
  verified_prices_without_source:
    "select count(*)::int as n from public.prices where price_status = 'verified' and source_id is null",
  approved_images_without_licence:
    "select count(*)::int as n from public.product_images where review_status = 'approved' and licence_type is null",
  images_variant_from_other_product:
    "select count(*)::int as n from public.product_images i join public.product_variants v on v.id = i.variant_id where v.product_id <> i.product_id",
  product_sources_without_source:
    "select count(*)::int as n from public.product_sources ps where not exists (select 1 from public.sources s where s.id = ps.source_id)",
};


/**
 * The gate the import's --apply path must pass. Returns the reasons it refuses; an empty list means
 * the records agree with each other and with the database the apply would write to.
 *
 * What this CAN check: the files are internally consistent, the restore record was made from this
 * manifest and this dump, the backup came from the database about to be migrated, and the scratch
 * restore did not target that database.
 *
 * What this CANNOT check: that the records were produced by the tools rather than typed by hand.
 * The manifest and the restore record are plain JSON files and are not signed. The gate guards
 * against mistakes and skipped steps, not against a deliberate forgery by someone with file access.
 */
export function applyGateProblems(
  manifest: BackupManifest,
  dump: Uint8Array,
  restore: RestoreRecord | null,
  manifestSha256: string,
  production: DbIdentity | null
): string[] {
  const problems = [...validateManifestShape(manifest), ...validateDump(dump, manifest)];
  if (!restore) return [...problems, "no restore record: the dump has not been restored into a scratch database"];
  if (restore.format !== RESTORE_FORMAT) problems.push(`restore record format must be ${RESTORE_FORMAT}`);
  if (restore.manifestSha256 !== manifestSha256) problems.push("restore record was made from a different manifest");
  if (restore.dumpSha256 !== manifest.dumpSha256) problems.push("restore record was made from a different dump");
  if (typeof restore.checkedAt !== "string" || Date.parse(restore.checkedAt) < Date.parse(manifest.createdAt)) {
    problems.push("restore record is older than its manifest, so it cannot have checked this backup");
  }

  if (!production) {
    problems.push("SUPABASE_DB_URL is not readable, so the target cannot be checked against the backup and the restore");
  } else {
    if (manifest.sourceHost !== production.host || manifest.sourceDatabase !== production.database) {
      problems.push("the backup was taken from a different database than the one the apply would write to");
    }
    if (restore.productionHost !== production.host || restore.productionDatabase !== production.database) {
      problems.push("the restore check compared against a different production database");
    }
    if (restore.scratchHost && restore.scratchHost === production.host) {
      problems.push("the restore record's scratch host is the production host");
    }
  }
  if (restore.scratchIsNotProduction !== true) problems.push("restore record does not confirm the restore target was a scratch database");

  for (const table of REQUIRED_TABLES) {
    if (restore.rowCounts?.[table] !== manifest.rowCounts[table]) {
      problems.push(`restored ${table} has ${restore.rowCounts?.[table]} rows; backup has ${manifest.rowCounts[table]}`);
    }
  }
  for (const name of Object.keys(RELATIONSHIP_CHECKS)) {
    if (restore.relationshipChecks?.[name] !== 0) problems.push(`restore relationship check failed: ${name}`);
  }
  return problems;
}
