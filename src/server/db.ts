import { Pool, type PoolConfig } from "pg";

/** The minimal query interface used by server code. Tests supply an in-memory implementation. */
export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set.");
  }
}

let pool: Pool | null = null;

/**
 * Connection settings. Certificate verification is always on for remote hosts. Only a loopback
 * address (a local development database) is connected without TLS.
 */
export function connectionConfig(databaseUrl: string, caPem?: string): PoolConfig {
  const url = new URL(databaseUrl);
  // Remove sslmode from the URL so it cannot override the verified TLS settings below.
  url.searchParams.delete("sslmode");
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  return {
    connectionString: url.toString(),
    ssl: local ? false : caPem ? { rejectUnauthorized: true, ca: caPem } : { rejectUnauthorized: true },
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
  };
}

/** The server-side database. Reads DATABASE_URL at runtime only; it is never sent to the browser. */
export function getDatabase(env: NodeJS.ProcessEnv = process.env): Queryable {
  const url = env.DATABASE_URL?.trim();
  if (!url) throw new DatabaseNotConfiguredError();
  // Optional PEM of the database provider CA, for providers whose chain is not in the default trust store.
  const ca = env.DATABASE_CA_CERT?.trim() || undefined;
  if (!pool) pool = new Pool(connectionConfig(url, ca));
  const activePool = pool;
  return {
    async query<T>(text: string, params?: unknown[]) {
      const result = await activePool.query(text, params as unknown[]);
      return { rows: result.rows as T[] };
    },
  };
}

/**
 * Runs a group of queries as the public reader role (gizmatch_reader), then returns to the login's own role.
 * Public catalogue reads use this, so row-level security and column grants apply to the public surface
 * even though the connection itself has broader rights. The client is released afterwards in all cases.
 */
export async function withReaderRole<T>(fn: (q: Queryable) => Promise<T>, env: NodeJS.ProcessEnv = process.env): Promise<T> {
  const url = env.DATABASE_URL?.trim();
  if (!url) throw new DatabaseNotConfiguredError();
  const ca = env.DATABASE_CA_CERT?.trim() || undefined;
  if (!pool) pool = new Pool(connectionConfig(url, ca));
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("set role gizmatch_reader");
    try {
      return await fn({
        async query<R>(text: string, params?: unknown[]) {
          const result = await client.query(text, params as unknown[]);
          return { rows: result.rows as R[] };
        },
      });
    } finally {
      await client.query("reset role").catch(() => {
        broken = true;
      });
    }
  } catch (error) {
    broken = true;
    throw error;
  } finally {
    client.release(broken);
  }
}
