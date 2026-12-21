import { loadValidatedCatalog } from "../../scripts/catalog/model";
import { loadCatalog, type LoadCounts } from "../../scripts/catalog/load";
import { migrate } from "../../scripts/catalog/migrate";
import { openMemoryDatabase, prepareSupabaseLikeDatabase, type SqlClient } from "../../scripts/catalog/db";

/** A fresh in-memory database with every migration applied and the catalogue loaded. */
export async function loadedDatabase(): Promise<{ db: SqlClient; counts: LoadCounts }> {
  const db = await openMemoryDatabase();
  await prepareSupabaseLikeDatabase(db);
  await migrate(db);
  const counts = await loadCatalog(db, loadValidatedCatalog(), { reconcile: false });
  return { db, counts };
}

/** Runs a query as a given API role, then returns to the owner role. */
export async function asRole<T = Record<string, unknown>>(
  db: SqlClient,
  role: "anon" | "authenticated" | "service_role",
  sql: string,
  params?: unknown[]
): Promise<T[]> {
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<T>(sql, params);
    return rows;
  } finally {
    await db.exec("reset role");
  }
}

/** Expects a statement to be refused. Resolves with the error message. */
export async function expectDenied(db: SqlClient, role: "anon" | "authenticated", sql: string, params?: unknown[]): Promise<string> {
  await db.exec(`set role ${role}`);
  try {
    await db.query(sql, params);
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.exec("reset role");
  }
  throw new Error(`Expected ${role} to be denied: ${sql}`);
}
