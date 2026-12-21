/**
 * JSON-to-Supabase importer.
 *
 *   npm run catalog:import               Dry run. Loads everything into an in-memory
 *                                        Postgres engine and checks parity. No network.
 *   npm run catalog:import -- --apply    Applies migrations, then loads the catalogue into
 *                                        the Supabase database named by SUPABASE_DB_URL.
 *   add --reconcile                      Required when the database already has products.
 *                                        Updates existing records. Never deletes products.
 *
 * SUPABASE_DB_URL is read from the environment or from the git-ignored file
 * .env.supabase.local. It is never printed.
 */
import type { Product } from "../../src/types";
import { loadLocalEnv, openMemoryDatabase, openSupabaseDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "./db";
import { loadValidatedCatalog } from "./model";
import { loadCatalog } from "./load";
import { migrate } from "./migrate";
import { diffProducts, readCatalogRead } from "./parity";

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const reconcile = args.has("--reconcile");

  loadLocalEnv(".env.supabase.local");
  const catalog = loadValidatedCatalog();
  console.log(`Validated ${catalog.canonical.length} products, ${catalog.source.brands.length} brands, ` +
    `${catalog.source.categories.length} categories, ${catalog.source.retailers.length} retailers.`);

  if (!apply) {
    const db = await openMemoryDatabase();
    try {
      await prepareSupabaseLikeDatabase(db);
      await migrate(db);
      const counts = await loadCatalog(db, catalog, { reconcile: false, verify: verifier(db, catalog.canonical) });
      console.log("Dry run (in-memory Postgres, nothing sent over the network):", counts);
      console.log("Parity: every product matches the JSON catalogue.");
    } finally {
      await db.close();
    }
    return;
  }

  const url = process.env.SUPABASE_DB_URL;
  if (!url) {
    console.error("SUPABASE_DB_URL is not set. Add it to the environment or .env.supabase.local.");
    process.exitCode = 1;
    return;
  }
  const db = await openSupabaseDatabase(url);
  try {
    const applied = await migrate(db);
    console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "Migrations already up to date.");
    const counts = await loadCatalog(db, catalog, { reconcile, verify: verifier(db, catalog.canonical) });
    console.log("Committed. Counts:", counts);
    console.log("Parity: every product matches the JSON catalogue.");
  } finally {
    await db.close();
  }
}

/** Parity check used inside the load transaction. Returns the number of differences. */
function verifier(db: SqlClient, expected: Product[]) {
  return async () => {
    const differences = diffProducts(expected, await readCatalogRead(db));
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
