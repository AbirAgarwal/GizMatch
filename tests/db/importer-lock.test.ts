import { afterEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import type { SqlClient } from "../../scripts/catalog/db";
import { loadValidatedCatalog } from "../../scripts/catalog/model";
import { loadCatalog } from "../../scripts/catalog/load";
import { migrate } from "../../scripts/catalog/migrate";
import { prepareSupabaseLikeDatabase } from "../../scripts/catalog/db";
import { loadedDatabase } from "./harness";

/**
 * Importer concurrency safeguards.
 *
 * Part 1 (PGlite, always runs): ORDER and RELEASE. PGlite is one in-process connection, so it can
 * show that the lock is taken first inside the transaction and released on commit and on rollback.
 * It CANNOT show that a second importer waits. A single connection cannot block itself.
 *
 * Part 2 (real PostgreSQL, runs only with TEST_POSTGRES_URL set to a DISPOSABLE, EMPTY database):
 * two separate connections. A held lock must make the importer wait, and both must finish with no
 * duplicates. This part was NOT run in the work that produced this file unless the report says so.
 */

const LOCK_SQL = "pg_advisory_xact_lock(hashtext('gizmatch:catalogue-import'))";

const opened: SqlClient[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

/** Wraps a client so every statement is recorded, in order. */
function recording(db: SqlClient, log: string[]): SqlClient {
  return {
    query: (text, params) => {
      log.push(text.trim());
      return db.query(text, params);
    },
    exec: (sql) => {
      log.push(sql.trim());
      return db.exec(sql);
    },
    close: () => db.close(),
  };
}

describe("PGlite: the importer takes its lock first, inside the transaction (ORDER)", () => {
  it("the first statement after begin is the advisory lock, before any read or write", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const log: string[] = [];
    await loadCatalog(recording(db, log), loadValidatedCatalog(), { reconcile: true });
    const begin = log.indexOf("begin");
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(log[begin + 1]).toContain(LOCK_SQL);
    const firstRead = log.findIndex((s, i) => i > begin + 1 && /\bfrom public\./.test(s));
    const lockAt = log.findIndex((s) => s.includes(LOCK_SQL));
    expect(lockAt).toBeLessThan(firstRead);
    expect(log.indexOf("commit")).toBeGreaterThan(lockAt);
  });

  it("the lock is taken before the existing-products check, so a refused run also holds it first", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    const log: string[] = [];
    await expect(loadCatalog(recording(db, log), loadValidatedCatalog(), { reconcile: false })).rejects.toThrow(/already holds/);
    const lockAt = log.findIndex((s) => s.includes(LOCK_SQL));
    const countAt = log.findIndex((s) => s.includes("count(*)"));
    expect(lockAt).toBeGreaterThanOrEqual(0);
    expect(lockAt).toBeLessThan(countAt);
  });
});

describe("PGlite: the lock is released on commit and on rollback (RELEASE)", () => {
  const heldLocks = async (db: SqlClient) =>
    (await db.query<{ n: number }>("select count(*)::int as n from pg_locks where locktype = 'advisory'")).rows[0].n;

  it("no advisory lock remains after a successful reconcile", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await loadCatalog(db, loadValidatedCatalog(), { reconcile: true });
    expect(await heldLocks(db)).toBe(0);
  });

  it("no advisory lock remains after a refused run that rolls back", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await expect(loadCatalog(db, loadValidatedCatalog(), { reconcile: false })).rejects.toThrow(/already holds/);
    expect(await heldLocks(db)).toBe(0);
  });

  it("a later run is not blocked by an earlier one that failed", async () => {
    const { db } = await loadedDatabase();
    opened.push(db);
    await expect(loadCatalog(db, loadValidatedCatalog(), { reconcile: false })).rejects.toThrow();
    await expect(loadCatalog(db, loadValidatedCatalog(), { reconcile: true })).resolves.toBeDefined();
  });
});

const REAL_URL = process.env.TEST_POSTGRES_URL;

/** A plain pg connection wrapped to the importer's interface. */
async function connectReal(url: string): Promise<{ db: SqlClient; raw: Client }> {
  const raw = new Client({ connectionString: url });
  await raw.connect();
  const db: SqlClient = {
    query: async <T>(text: string, params?: unknown[]) => ({ rows: (await raw.query(text, params)).rows as T[] }),
    exec: async (sql: string) => {
      await raw.query(sql);
    },
    close: () => raw.end(),
  };
  return { db, raw };
}

describe.skipIf(!REAL_URL)("real PostgreSQL: a held lock makes a second importer wait (TEST_POSTGRES_URL)", () => {
  it("the second reconcile waits for the first, then finishes with the same rows and no duplicates", async () => {
    const catalog = loadValidatedCatalog();
    const first = await connectReal(REAL_URL!);
    const second = await connectReal(REAL_URL!);
    const holder = await connectReal(REAL_URL!);
    try {
      await prepareSupabaseLikeDatabase(first.db);
      await migrate(first.db);
      await loadCatalog(first.db, catalog, { reconcile: false });
      const before = await first.db.query<{ n: number }>("select count(*)::int n from public.product_variants");

      // A running importer, simulated by holding the same lock in another session.
      await holder.db.exec("begin");
      await holder.db.exec(`select ${LOCK_SQL}`);
      const running = loadCatalog(second.db, catalog, { reconcile: true });

      // The second importer must be blocked on the lock, not interleaving with the holder.
      let blocked = false;
      for (let i = 0; i < 100 && !blocked; i++) {
        const { rows } = await first.db.query<{ n: number }>(
          "select count(*)::int n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()"
        );
        blocked = rows[0].n > 0;
        if (!blocked) await new Promise((r) => setTimeout(r, 100));
      }
      expect(blocked).toBe(true);

      await holder.db.exec("commit");
      await running;
      const after = await first.db.query<{ n: number }>("select count(*)::int n from public.product_variants");
      expect(after.rows[0].n).toBe(before.rows[0].n);
    } finally {
      await holder.db.close();
      await second.db.close();
      await first.db.close();
    }
  });
});
