/**
 * Backup workflow commands. Each step is separate and writes its own file.
 *
 *   npm run catalog:backup -- create --out-dir <folder>
 *       Dumps the public schema AND data from SUPABASE_DB_URL with pg_dump (plain SQL), counts the
 *       rows of every required table, writes <name>.sql and <name>.manifest.json, then validates the
 *       dump against the manifest. Requires pg_dump on PATH and SUPABASE_CA_CERT_PATH.
 *
 *   npm run catalog:backup -- validate --manifest <file>
 *       Re-checks the dump against its manifest (size, SHA-256, schema, data row counts).
 *
 *   npm run catalog:backup -- restore-check --manifest <file> --scratch-env SCRATCH_DB_URL
 *       Restores the dump into a SCRATCH database named in the given environment variable, then
 *       compares row counts and runs relationship checks. Requires SUPABASE_DB_URL to be set, so the
 *       scratch target can be compared with production; refuses a scratch host equal to the
 *       production host, and refuses a scratch database that already holds catalogue tables.
 *       Requires psql on PATH. Writes <name>.restore.json next to the manifest.
 *
 * Connection details are passed to pg_dump and psql as PG* environment variables, never as
 * command-line arguments, so a database password does not appear in the process list.
 * TLS is verified (sslmode=verify-full with the CA from SUPABASE_CA_CERT_PATH); nothing disables it.
 *
 * The import's --apply path reads the manifest and the restore record and refuses to run unless
 * they agree with each other and with SUPABASE_DB_URL (see applyGateProblems in backup.ts).
 * Secrets are never printed.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadLocalEnv, openSupabaseDatabase, type SqlClient } from "./db";
import { libpqEnv } from "./libpq";
import {
  MANIFEST_FORMAT,
  RELATIONSHIP_CHECKS,
  REQUIRED_TABLES,
  RESTORE_FORMAT,
  dbIdentity,
  sha256Hex,
  validateDump,
  validateManifestShape,
  type BackupManifest,
  type RestoreRecord,
} from "./backup";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function countRows(db: SqlClient): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of REQUIRED_TABLES) {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
    counts[table] = rows[0].n;
  }
  return counts;
}

function runOrThrow(command: string, args: string[], env: NodeJS.ProcessEnv): void {
  const result = spawnSync(command, args, { env, stdio: ["ignore", "inherit", "inherit"] });
  if (result.error) throw new Error(`${command} could not be started: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`);
}

async function create(): Promise<void> {
  loadLocalEnv(".env.supabase.local");
  const outDir = arg("--out-dir");
  const url = process.env.SUPABASE_DB_URL;
  if (!outDir) throw new Error("create needs --out-dir <folder>");
  if (!url) throw new Error("SUPABASE_DB_URL is not set. Add it to .env.supabase.local.");
  const source = dbIdentity(url);
  if (!source) throw new Error("SUPABASE_DB_URL cannot be read as a connection URL.");
  fs.mkdirSync(outDir, { recursive: true });

  const base = `gizmatch-${stamp()}`;
  const dumpPath = path.join(outDir, `${base}.sql`);
  const manifestPath = path.join(outDir, `${base}.manifest.json`);

  // Plain SQL, schema and data, public schema only. No --schema-only and no --data-only: both are needed.
  runOrThrow(
    "pg_dump",
    ["--format=plain", "--no-owner", "--no-privileges", "--schema=public", "--file", dumpPath],
    { ...process.env, ...libpqEnv(url, process.env.SUPABASE_CA_CERT_PATH) }
  );

  const db = await openSupabaseDatabase(url);
  let rowCounts: Record<string, number>;
  try {
    rowCounts = await countRows(db);
  } finally {
    await db.close();
  }
  const bytes = fs.readFileSync(dumpPath);
  const manifest: BackupManifest = {
    format: MANIFEST_FORMAT,
    createdAt: new Date().toISOString(),
    dumpFile: path.basename(dumpPath),
    dumpSha256: sha256Hex(bytes),
    dumpBytes: bytes.length,
    rowCounts,
    sourceHost: source.host,
    sourceDatabase: source.database,
  };
  const problems = [...validateManifestShape(manifest), ...validateDump(bytes, manifest)];
  if (problems.length) {
    throw new Error(`The new dump does not validate and no manifest was written:\n  ${problems.join("\n  ")}`);
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Dump written: ${dumpPath}`);
  console.log(`Manifest written: ${manifestPath}`);
  console.log("Row counts:", rowCounts);
}

function readManifest(manifestPath: string): { manifest: BackupManifest; manifestSha256: string; dump: Buffer; dumpPath: string } {
  const manifestBytes = fs.readFileSync(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString("utf8").replace(/^\uFEFF/, "")) as BackupManifest;
  const shape = validateManifestShape(manifest);
  if (shape.length) throw new Error(`Manifest is not valid:\n  ${shape.join("\n  ")}`);
  const dumpPath = path.join(path.dirname(manifestPath), path.basename(manifest.dumpFile));
  if (!fs.existsSync(dumpPath)) throw new Error(`Dump file not found next to the manifest: ${manifest.dumpFile}`);
  return { manifest, manifestSha256: sha256Hex(manifestBytes), dump: fs.readFileSync(dumpPath), dumpPath };
}

function validate(): void {
  const manifestPath = arg("--manifest");
  if (!manifestPath) throw new Error("validate needs --manifest <file>");
  const { manifest, dump } = readManifest(manifestPath);
  const problems = validateDump(dump, manifest);
  if (problems.length) throw new Error(`Dump does not match its manifest:\n  ${problems.join("\n  ")}`);
  console.log(`Valid: ${manifest.dumpFile} (${dump.length} bytes) matches its manifest for ${REQUIRED_TABLES.length} tables.`);
}

async function restoreCheck(): Promise<void> {
  loadLocalEnv(".env.supabase.local");
  const manifestPath = arg("--manifest");
  const envName = arg("--scratch-env");
  if (!manifestPath || !envName) throw new Error("restore-check needs --manifest <file> and --scratch-env <variable name>");
  const scratchUrl = process.env[envName];
  if (!scratchUrl) throw new Error(`${envName} is not set`);

  // Production must be known to compare against. Without it the scratch target cannot be shown to be
  // a different database, so the record is not written at all.
  const productionUrl = process.env.SUPABASE_DB_URL;
  const production = dbIdentity(productionUrl);
  if (!production) throw new Error("SUPABASE_DB_URL is not set or unreadable. The restore cannot be checked against production, so no record is written.");
  const scratch = dbIdentity(scratchUrl);
  if (!scratch) throw new Error(`${envName} cannot be read as a connection URL.`);
  if (scratch.host === production.host) {
    throw new Error("Refused: the scratch target is on the production host. Use a separate, empty scratch database.");
  }

  const { manifest, manifestSha256, dump, dumpPath } = readManifest(manifestPath);
  const problems = validateDump(dump, manifest);
  if (problems.length) throw new Error(`Dump does not match its manifest; nothing was restored:\n  ${problems.join("\n  ")}`);

  const db = await openSupabaseDatabase(scratchUrl);
  try {
    const { rows } = await db.query<{ t: string | null }>("select to_regclass('public.products')::text as t");
    if (rows[0].t !== null) throw new Error("Refused: the scratch database already holds catalogue tables. Use an empty database.");
  } finally {
    await db.close();
  }

  // Connection details go in the environment, not on the command line (see libpqEnv).
  runOrThrow(
    "psql",
    ["--no-psqlrc", "--set", "ON_ERROR_STOP=1", "--quiet", "--file", dumpPath],
    { ...process.env, ...libpqEnv(scratchUrl, process.env.SUPABASE_CA_CERT_PATH) }
  );

  const verify = await openSupabaseDatabase(scratchUrl);
  try {
    const rowCounts = await countRows(verify);
    const relationshipChecks: Record<string, number> = {};
    for (const [name, sql] of Object.entries(RELATIONSHIP_CHECKS)) {
      const { rows } = await verify.query<{ n: number }>(sql);
      relationshipChecks[name] = rows[0].n;
    }
    const record: RestoreRecord = {
      format: RESTORE_FORMAT,
      dumpSha256: manifest.dumpSha256,
      manifestSha256,
      checkedAt: new Date().toISOString(),
      scratchHost: scratch.host,
      scratchDatabase: scratch.database,
      productionHost: production.host,
      productionDatabase: production.database,
      scratchIsNotProduction: scratch.host !== production.host,
      rowCounts,
      relationshipChecks,
    };
    const outPath = manifestPath.replace(/\.manifest\.json$/, ".restore.json");
    fs.writeFileSync(outPath, JSON.stringify(record, null, 2));
    console.log(`Restore record written: ${outPath}`);
    console.log("Row counts after restore:", rowCounts);
    console.log("Relationship checks (each must be 0):", relationshipChecks);
  } finally {
    await verify.close();
  }
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (command === "create") return create();
  if (command === "validate") return validate();
  if (command === "restore-check") return restoreCheck();
  throw new Error("Usage: backup-cli.ts create|validate|restore-check (see the header of this file)");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
