/**
 * The backup gate for the importer's --apply path. Reads the manifest, its dump and the scratch
 * restore record, and refuses with every reason it fails. No database connection and no write.
 *
 * The approver name is a LABEL for the run's record. It is not authentication: anyone who can run
 * the command can type any name. It is recorded so a reviewer can see who said they approved.
 */
import fs from "node:fs";
import path from "node:path";
import { applyGateProblems, dbIdentity, sha256Hex, type BackupManifest, type RestoreRecord } from "./backup";

export interface ApplyGateInput {
  manifestPath?: string;
  recordPath?: string;
  approvedBy?: string;
  /** The URL the apply would write to (SUPABASE_DB_URL). Only its host and database name are read. */
  productionUrl?: string;
}

export interface ApplyGatePass {
  approvedBy: string;
  dumpFile: string;
}

/** Reads a --flag value from an argv-style list, or undefined. */
export function flagValueFrom(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

export function applyGateInputFrom(argv: string[], productionUrl?: string): ApplyGateInput {
  return {
    manifestPath: flagValueFrom(argv, "--backup-manifest"),
    recordPath: flagValueFrom(argv, "--restore-record"),
    approvedBy: flagValueFrom(argv, "--approved-by")?.trim(),
    productionUrl,
  };
}

/** Returns the approval details when the gate passes. Throws with every reason when it does not. */
export function checkApplyGate(input: ApplyGateInput): ApplyGatePass {
  const missing: string[] = [];
  if (!input.manifestPath) missing.push("--backup-manifest <file>");
  if (!input.recordPath) missing.push("--restore-record <file>");
  if (!input.approvedBy) missing.push("--approved-by <name>");
  if (missing.length) throw new Error(`--apply needs: ${missing.join(", ")}. Nothing was changed.`);

  const manifestPath = input.manifestPath!;
  if (!fs.existsSync(manifestPath)) throw new Error(`Backup manifest not found: ${manifestPath}. Nothing was changed.`);
  const manifestBytes = fs.readFileSync(manifestPath);
  const manifest = JSON.parse(manifestBytes.toString("utf8").replace(/^\uFEFF/, "")) as BackupManifest;
  const dumpPath = path.join(path.dirname(manifestPath), path.basename(String(manifest.dumpFile)));
  const dump = fs.existsSync(dumpPath) ? fs.readFileSync(dumpPath) : new Uint8Array();
  const record = fs.existsSync(input.recordPath!)
    ? (JSON.parse(fs.readFileSync(input.recordPath!, "utf8").replace(/^\uFEFF/, "")) as RestoreRecord)
    : null;

  const problems = applyGateProblems(
    manifest,
    dump,
    record,
    sha256Hex(manifestBytes),
    dbIdentity(input.productionUrl)
  );
  if (problems.length) {
    throw new Error(`Backup gate refused the apply. Nothing was changed:\n  ${problems.join("\n  ")}`);
  }
  return { approvedBy: input.approvedBy!, dumpFile: manifest.dumpFile };
}
