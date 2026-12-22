/**
 * JSON-to-Supabase importer.
 *
 *   npm run catalog:import               Dry run. Loads everything into an in-memory
 *                                        Postgres engine, runs a second (reconcile) import to
 *                                        prove repeat imports change nothing, and checks parity.
 *                                        No network.
 *   npm run catalog:import -- --apply --backup-manifest <file> --restore-record <file> --approved-by <name>
 *                                        Applies migrations, then loads the catalogue into the
 *                                        Supabase database named by SUPABASE_DB_URL. Refuses to run
 *                                        unless the backup manifest validates against its dump AND a
 *                                        restore record from a scratch database matches it exactly
 *                                        (see backup-cli.ts). The TLS certificate is required:
 *                                        SUPABASE_CA_CERT_PATH.
 *   add --reconcile                      Required when the database already has products.
 *   add --accept-changes                 Allows a reconcile that changes existing data. Without it
 *                                        the run stops, lists the changes, and writes nothing.
 *
 * Secrets are read from the environment or .env.supabase.local and are never printed.
 */
import type { Product } from "../../src/types";
import {
  loadLocalEnv,
  openMemoryDatabase,
  openSupabaseDatabase,
  prepareSupabaseLikeDatabase,
  type SqlClient,
} from "./db";
import { loadValidatedCatalog } from "./model";
import { loadCatalog, type LoadCounts } from "./load";
import { migrate } from "./migrate";
import { diffProducts, publicScope, readCatalogRead } from "./parity";
import { applyGateInputFrom, checkApplyGate } from "./apply-gate";

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const reconcile = args.has("--reconcile");
  const acceptChanges = args.has("--accept-changes");

  loadLocalEnv(".env.supabase.local");
  const catalog = loadValidatedCatalog();
  console.log(
    `Validated ${catalog.canonical.length} products, ${catalog.source.brands.length} brands, ` +
      `${catalog.source.categories.length} categories, ${catalog.source.retailers.length} retailers.`
  );

  if (!apply) {
    const db = await openMemoryDatabase();
    try {
      await prepareSupabaseLikeDatabase(db);
      await migrate(db);
      const first = await loadCatalog(db, catalog, { reconcile: false, verify: verifier(db, catalog.canonical) });
      console.log("Dry run, first load (in-memory Postgres, nothing sent over the network):", first);
      // A repeat import must change nothing and must not need --accept-changes.
      const second = await loadCatalog(db, catalog, { reconcile: true, verify: verifier(db, catalog.canonical) });
      const same = JSON.stringify(first) === JSON.stringify(second);
      console.log(`Repeat import: ${same ? "no change in row counts" : "COUNTS CHANGED"}.`);
      if (!same) throw new Error("A repeat import changed row counts.");
      console.log("Parity: every product matches the JSON catalogue.");
    } finally {
      await db.close();
    }
    return;
  }

  // The apply path writes to a real database. It runs only after a validated backup and a passing
  // restore into a scratch database (see backup-cli.ts). Any missing or mismatched piece stops it here,
  // before a connection is opened.
  const gate = checkApplyGate(applyGateInputFrom(process.argv.slice(2), process.env.SUPABASE_DB_URL));
  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    console.error("SUPABASE_DB_URL is not set. Add it to .env.supabase.local.");
    process.exitCode = 1;
    return;
  }
  console.log(`Backup gate passed. Approved by: ${gate.approvedBy}. Backup: ${gate.dumpFile}.`);
  const db = await openSupabaseDatabase(url);
  try {
    const applied = await migrate(db);
    console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "Migrations already up to date.");
    const counts: LoadCounts = await loadCatalog(db, catalog, { reconcile, acceptChanges, verify: verifier(db, catalog.canonical) });
    console.log("Committed. Counts:", counts);
    console.log("Parity: every product matches the JSON catalogue.");
  } finally {
    await db.close();
  }
}

/** Parity check used inside the load transaction. Returns the number of differences. */
function verifier(db: SqlClient, expected: Product[]) {
  return async () => {
    const differences = diffProducts(publicScope(expected), await readCatalogRead(db));
    for (const d of differences.slice(0, 20)) {
      console.error(`  ${d.productId} ${d.field}: expected ${JSON.stringify(d.expected)} got ${JSON.stringify(d.actual)}`);
    }
    return differences.length;
  };
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
