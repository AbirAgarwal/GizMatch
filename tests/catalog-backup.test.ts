import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MANIFEST_FORMAT,
  RELATIONSHIP_CHECKS,
  REQUIRED_TABLES,
  RESTORE_FORMAT,
  applyGateProblems,
  dbIdentity,
  sha256Hex,
  validateDump,
  validateManifestShape,
  type BackupManifest,
  type RestoreRecord,
} from "../scripts/catalog/backup";
import { applyGateInputFrom, checkApplyGate } from "../scripts/catalog/apply-gate";
import { libpqEnv } from "../scripts/catalog/libpq";

/**
 * A synthetic pg_dump-style plain file: a CREATE TABLE and a COPY block for every required table.
 * `omitData` and `truncate` break it on purpose, so each test shows one way a dump can be wrong.
 */
function dumpText(counts: Record<string, number>, options: { omitData?: string[]; truncate?: string[]; omitSchema?: string[] } = {}): string {
  const lines: string[] = [];
  for (const t of REQUIRED_TABLES) {
    if (!options.omitSchema?.includes(t)) lines.push(`CREATE TABLE public.${t} (`, "  id text", ");", "");
    if (options.omitData?.includes(t)) continue;
    lines.push(`COPY public.${t} (id) FROM stdin;`);
    for (let i = 0; i < counts[t]; i++) lines.push(`row-${i}`);
    if (!options.truncate?.includes(t)) lines.push("\\.");
    lines.push("");
  }
  return lines.join("\n") + "\n";
}

const PRODUCTION = { host: "project-ref.supabase.test", database: "postgres" };
const SCRATCH = { host: "scratch.example.test", database: "gizmatch_restore" };

function countsWithProducts(n = 31): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of REQUIRED_TABLES) counts[t] = 2;
  counts.products = n;
  return counts;
}

function manifestFor(text: string, counts: Record<string, number>, overrides: Partial<BackupManifest> = {}): BackupManifest {
  const bytes = Buffer.from(text, "utf8");
  return {
    format: MANIFEST_FORMAT,
    createdAt: "2026-12-23T00:00:00.000Z",
    dumpFile: "gizmatch-test.sql",
    dumpSha256: sha256Hex(bytes),
    dumpBytes: bytes.length,
    rowCounts: counts,
    sourceHost: PRODUCTION.host,
    sourceDatabase: PRODUCTION.database,
    ...overrides,
  };
}

/** A restore record as the restore check writes it, for a given manifest. */
function restoreFor(manifest: BackupManifest, manifestSha256: string, overrides: Partial<RestoreRecord> = {}): RestoreRecord {
  const relationshipChecks: Record<string, number> = {};
  for (const name of Object.keys(RELATIONSHIP_CHECKS)) relationshipChecks[name] = 0;
  return {
    format: RESTORE_FORMAT,
    dumpSha256: manifest.dumpSha256,
    manifestSha256,
    checkedAt: "2026-12-23T01:00:00.000Z",
    scratchHost: SCRATCH.host,
    scratchDatabase: SCRATCH.database,
    productionHost: PRODUCTION.host,
    productionDatabase: PRODUCTION.database,
    scratchIsNotProduction: true,
    rowCounts: { ...manifest.rowCounts },
    relationshipChecks,
    ...overrides,
  };
}

const counts = countsWithProducts();
const text = dumpText(counts);
const manifest = manifestFor(text, counts);
const bytes = Buffer.from(text, "utf8");
const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2));
const manifestSha = sha256Hex(manifestBytes);

describe("a dump is checked for schema AND data, row by row", () => {
  it("a complete dump matching its manifest is valid", () => {
    expect(validateDump(bytes, manifest)).toEqual([]);
  });

  it("an empty file is refused", () => {
    expect(validateDump(new Uint8Array(), { ...manifest, dumpBytes: 0 })).toEqual(["dump file is empty"]);
  });

  it("a schema-only dump (table definitions, no data) is refused, even though the tables are there", () => {
    const schemaOnly = dumpText(counts, { omitData: [...REQUIRED_TABLES] });
    const problems = validateDump(Buffer.from(schemaOnly, "utf8"), manifestFor(schemaOnly, counts));
    expect(problems.join(" ")).toMatch(/expected one data block for products, found 0/);
  });

  it("a dump missing one table's data is refused for that table", () => {
    const missing = dumpText(counts, { omitData: ["prices"] });
    const problems = validateDump(Buffer.from(missing, "utf8"), manifestFor(missing, counts));
    expect(problems.join(" ")).toMatch(/expected one data block for prices, found 0/);
  });

  it("a dump missing one table's definition is refused", () => {
    const missing = dumpText(counts, { omitSchema: ["verification_events"] });
    const problems = validateDump(Buffer.from(missing, "utf8"), manifestFor(missing, counts));
    expect(problems.join(" ")).toMatch(/schema for verification_events is missing/);
  });

  it("a data block that is never terminated is refused", () => {
    const cut = dumpText(counts, { truncate: ["product_images"] });
    const problems = validateDump(Buffer.from(cut, "utf8"), manifestFor(cut, counts));
    expect(problems.join(" ")).toMatch(/data block for product_images is not terminated/);
  });

  it("a dump with fewer rows than the manifest records is refused", () => {
    const fewer = dumpText({ ...counts, products: 30 });
    const problems = validateDump(Buffer.from(fewer, "utf8"), manifest);
    expect(problems.join(" ")).toMatch(/products: dump holds 30 rows; manifest recorded 31/);
  });

  it("a dump altered after the manifest was made is refused by its checksum", () => {
    const altered = text.replace("row-0", "row-X");
    const problems = validateDump(Buffer.from(altered, "utf8"), manifest);
    expect(problems.join(" ")).toMatch(/SHA-256 does not match/);
  });
});

describe("the manifest must describe a catalogue backup from a named database", () => {
  it("a well-formed manifest has no problems", () => {
    expect(validateManifestShape(manifest)).toEqual([]);
  });

  it("a manifest with no products is refused: it cannot be the catalogue", () => {
    expect(validateManifestShape({ ...manifest, rowCounts: { ...counts, products: 0 } }).join(" ")).toMatch(/not a catalogue backup/);
  });

  it("a manifest that omits a required table is refused", () => {
    const { prices: _omitted, ...rest } = counts;
    expect(validateManifestShape({ ...manifest, rowCounts: rest }).join(" ")).toMatch(/missing prices/);
  });

  it("a manifest with the wrong format is refused", () => {
    expect(validateManifestShape({ ...manifest, format: "something-else" }).join(" ")).toMatch(/format must be/);
  });

  it("a manifest that does not say which database it came from is refused", () => {
    expect(validateManifestShape({ ...manifest, sourceHost: "" }).join(" ")).toMatch(/sourceHost is missing/);
  });
});

describe("the apply gate refuses unless the manifest, the dump, the restore and the target all agree", () => {
  const gate = (overrides: Partial<RestoreRecord> = {}, m = manifest, sha = manifestSha, prod = PRODUCTION) =>
    applyGateProblems(m, bytes, restoreFor(m, sha, overrides), sha, prod);

  it("passes when every record agrees and the target is the database that was backed up", () => {
    expect(gate()).toEqual([]);
  });

  it("refuses when there is no restore record at all", () => {
    expect(applyGateProblems(manifest, bytes, null, manifestSha, PRODUCTION).join(" ")).toMatch(/no restore record/);
  });

  it("refuses a restore record made from a different manifest, even when the dump matches", () => {
    const other = restoreFor(manifest, "0".repeat(64));
    expect(applyGateProblems(manifest, bytes, other, manifestSha, PRODUCTION).join(" ")).toMatch(/different manifest/);
  });

  it("refuses a restore record made from a different dump", () => {
    expect(gate({ dumpSha256: "0".repeat(64) })).toEqual(expect.arrayContaining([expect.stringMatching(/different dump/)]));
  });

  it("refuses a backup taken from a different database than the apply would write to", () => {
    const other = { host: "another-project.supabase.test", database: "postgres" };
    const m = manifestFor(text, counts, { sourceHost: other.host });
    const sha = sha256Hex(Buffer.from(JSON.stringify(m)));
    expect(applyGateProblems(m, bytes, restoreFor(m, sha), sha, PRODUCTION).join(" ")).toMatch(/different database than the one the apply would write to/);
  });

  it("refuses when SUPABASE_DB_URL cannot be read, because the target cannot be checked", () => {
    expect(applyGateProblems(manifest, bytes, restoreFor(manifest, manifestSha), manifestSha, null).join(" ")).toMatch(/not readable/);
  });

  it("refuses a restore check that compared against a different production database", () => {
    expect(gate({ productionHost: "other-production.supabase.test" })).toEqual(
      expect.arrayContaining([expect.stringMatching(/compared against a different production database/)])
    );
  });

  it("refuses a restore record whose scratch host is the production host", () => {
    expect(gate({ scratchHost: PRODUCTION.host })).toEqual(
      expect.arrayContaining([expect.stringMatching(/scratch host is the production host/)])
    );
  });

  it("refuses a restore record that does not confirm a scratch target (no production comparison was made)", () => {
    expect(gate({ scratchIsNotProduction: false })).toEqual(
      expect.arrayContaining([expect.stringMatching(/does not confirm the restore target was a scratch database/)])
    );
  });

  it("refuses a restore record older than the manifest, which could not have checked this backup", () => {
    expect(gate({ checkedAt: "2020-01-01T00:00:00.000Z" })).toEqual(
      expect.arrayContaining([expect.stringMatching(/older than its manifest/)])
    );
  });

  it("refuses when a restored table has a different row count", () => {
    expect(gate({ rowCounts: { ...counts, prices: 1 } }).join(" ")).toMatch(/restored prices has 1 rows; backup has 2/);
  });

  it("refuses when any relationship check is non-zero", () => {
    const broken = gate({ relationshipChecks: { ...restoreFor(manifest, manifestSha).relationshipChecks, variants_without_product: 3 } });
    expect(broken.join(" ")).toMatch(/relationship check failed: variants_without_product/);
  });

  it("refuses a dump that does not validate, even with a passing restore record", () => {
    const schemaOnly = dumpText(counts, { omitData: [...REQUIRED_TABLES] });
    expect(
      applyGateProblems(manifest, Buffer.from(schemaOnly, "utf8"), restoreFor(manifest, manifestSha), manifestSha, PRODUCTION).join(" ")
    ).toMatch(/expected one data block/);
  });
});

describe("the gate on files, as the importer runs it", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = "";
  });

  /** Writes a dump, its manifest and (optionally) a restore record made from the manifest file bytes. */
  function scratchFiles(options: { record?: boolean; text?: string; manifestOverrides?: Partial<BackupManifest> } = {}) {
    dir = mkdtempSync(path.join(tmpdir(), "gizmatch-gate-"));
    const dumpBody = options.text ?? text;
    const m = manifestFor(dumpBody, counts, options.manifestOverrides);
    const mBytes = Buffer.from(JSON.stringify(m, null, 2));
    writeFileSync(path.join(dir, "gizmatch-test.sql"), dumpBody);
    writeFileSync(path.join(dir, "gizmatch-test.manifest.json"), mBytes);
    if (options.record !== false) {
      writeFileSync(path.join(dir, "gizmatch-test.restore.json"), JSON.stringify(restoreFor(m, sha256Hex(mBytes))));
    }
    return {
      manifestPath: path.join(dir, "gizmatch-test.manifest.json"),
      recordPath: path.join(dir, "gizmatch-test.restore.json"),
    };
  }

  const productionUrl = `postgresql://postgres.project-ref:secret@${PRODUCTION.host}:5432/${PRODUCTION.database}`;

  it("passes with a manifest, a restore record, an approver and the production URL", () => {
    const { manifestPath, recordPath } = scratchFiles();
    expect(checkApplyGate({ manifestPath, recordPath, approvedBy: "owner", productionUrl })).toEqual({
      approvedBy: "owner",
      dumpFile: "gizmatch-test.sql",
    });
  });

  it("refuses without an approver name", () => {
    const { manifestPath, recordPath } = scratchFiles();
    expect(() => checkApplyGate({ manifestPath, recordPath, productionUrl })).toThrow(/--approved-by <name>/);
  });

  it("refuses without a backup manifest", () => {
    expect(() => checkApplyGate({ recordPath: "x", approvedBy: "owner", productionUrl })).toThrow(/--backup-manifest <file>/);
  });

  it("refuses when the manifest file does not exist", () => {
    expect(() => checkApplyGate({ manifestPath: "does-not-exist.json", recordPath: "x", approvedBy: "owner", productionUrl })).toThrow(/not found/);
  });

  it("refuses when the restore record file is absent (no scratch restore was done)", () => {
    const { manifestPath, recordPath } = scratchFiles({ record: false });
    expect(() => checkApplyGate({ manifestPath, recordPath, approvedBy: "owner", productionUrl })).toThrow(/no restore record/);
  });

  it("refuses when the production URL is not given to the gate", () => {
    const { manifestPath, recordPath } = scratchFiles();
    expect(() => checkApplyGate({ manifestPath, recordPath, approvedBy: "owner" })).toThrow(/not readable/);
  });

  it("refuses a manifest edited after its restore record was made (the record names the old manifest bytes)", () => {
    const { manifestPath, recordPath } = scratchFiles();
    writeFileSync(manifestPath, readFileSync(manifestPath, "utf8").replace('"products": 31', '"products": 31 '));
    expect(() => checkApplyGate({ manifestPath, recordPath, approvedBy: "owner", productionUrl })).toThrow(/different manifest/);
  });

  it("refuses a schema-only dump on disk, even with a record", () => {
    const schemaOnly = dumpText(counts, { omitData: [...REQUIRED_TABLES] });
    const { manifestPath, recordPath } = scratchFiles({ text: schemaOnly });
    expect(() => checkApplyGate({ manifestPath, recordPath, approvedBy: "owner", productionUrl })).toThrow(/Nothing was changed/);
  });

  it("reads the flags from an argument list, and carries the production URL", () => {
    expect(
      applyGateInputFrom(["--apply", "--backup-manifest", "m.json", "--restore-record", "r.json", "--approved-by", " Owner "], "postgresql://x")
    ).toEqual({ manifestPath: "m.json", recordPath: "r.json", approvedBy: "Owner", productionUrl: "postgresql://x" });
  });
});

describe("the backup tools never put the database password on a command line", () => {
  const url = "postgresql://postgres.project-ref:s3cret%2Fpw@db.example.test:5432/postgres";
  const ca = path.join(tmpdir(), "gizmatch-test-ca.pem");

  it("libpqEnv carries host, user, password and database in the environment, with verified TLS", () => {
    writeFileSync(ca, "test");
    try {
      const env = libpqEnv(url, ca);
      expect(env).toMatchObject({
        PGHOST: "db.example.test",
        PGPORT: "5432",
        PGUSER: "postgres.project-ref",
        PGPASSWORD: "s3cret/pw",
        PGDATABASE: "postgres",
        PGSSLMODE: "verify-full",
        PGSSLROOTCERT: ca,
      });
    } finally {
      rmSync(ca, { force: true });
    }
  });

  it("libpqEnv refuses to run without a certificate, so TLS verification is never skipped", () => {
    expect(() => libpqEnv(url, undefined)).toThrow(/SUPABASE_CA_CERT_PATH is not set/);
  });

  it("the CLI source passes no connection URL to pg_dump or psql as an argument", () => {
    const source = readFileSync(path.join(process.cwd(), "scripts", "catalog", "backup-cli.ts"), "utf8");
    expect(source).not.toMatch(/"--dbname"/);
    expect(source).not.toMatch(/--dbname",\s*(url|scratchUrl)/);
  });

  it("dbIdentity returns host and database only, never the password", () => {
    expect(dbIdentity(url)).toEqual({ host: "db.example.test", database: "postgres" });
    expect(JSON.stringify(dbIdentity(url))).not.toMatch(/s3cret/);
  });
});
