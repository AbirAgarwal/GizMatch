/**
 * Database connections for the catalogue scripts.
 *
 *  - openMemoryDatabase(): a real Postgres engine (PGlite, in memory) used for dry runs
 *    and tests. Nothing is sent over the network.
 *  - openSupabaseDatabase(url): a direct Postgres connection to a Supabase project,
 *    used only by the importer. The URL carries the database password and must come
 *    from an environment variable or a git-ignored local file. Never commit it.
 */
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "pg";
import type { Queryable } from "./load";

export interface SqlClient extends Queryable {
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export async function openMemoryDatabase(): Promise<SqlClient> {
  const pg = new PGlite();
  await pg.waitReady;
  return {
    query: async <T>(text: string, params?: unknown[]) => {
      const result = await pg.query<T & Record<string, unknown>>(text, params);
      return { rows: result.rows as T[] };
    },
    exec: async (sql: string) => {
      await pg.exec(sql);
    },
    close: async () => {
      await pg.close();
    },
  };
}

/**
 * Recreates the parts of a Supabase project that the migrations depend on: the API roles
 * (anon, authenticated, service_role, where service_role bypasses row-level security),
 * the default grants Supabase gives public tables, and a minimal storage schema. Used only
 * for local dry runs and tests. A real project already provides all of this.
 */
export async function prepareSupabaseLikeDatabase(db: SqlClient): Promise<void> {
  await db.exec(`
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    end $$;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create schema if not exists storage;
    grant usage on schema storage to anon, authenticated, service_role;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table if not exists storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets (id),
      name text,
      created_at timestamptz default now()
    );
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.buckets to anon, authenticated, service_role;
  `);
}

/**
 * NEXT_PUBLIC_SUPABASE_URL must be the project origin only, for example https://<ref>.supabase.co.
 * A path such as /rest/v1/ breaks every request, so it is refused here with a clear message.
 */
export function supabaseOrigin(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL must be only https://<project-ref>.supabase.co, with no path");
  }
  return url.origin;
}

/**
 * TLS settings for the Supabase database. Certificate verification is always on. The
 * connection is checked against the Supabase root certificate, which the Supabase dashboard
 * provides per project (Project Settings → Database → SSL Configuration). Nothing here
 * disables verification.
 */
export function supabaseSslConfig(caPath: string | undefined): { ca: string; rejectUnauthorized: true } {
  if (!caPath) {
    throw new Error(
      "SUPABASE_CA_CERT_PATH is not set. Download the Supabase root certificate from the dashboard " +
        "(Project Settings → Database → SSL Configuration) and set this variable to its path. " +
        "The importer will not connect without certificate verification."
    );
  }
  if (!fs.existsSync(caPath)) throw new Error(`SUPABASE_CA_CERT_PATH points to a missing file: ${caPath}`);
  return { ca: fs.readFileSync(caPath, "utf8"), rejectUnauthorized: true };
}

/**
 * Removes sslmode from a connection string. A URL parameter such as sslmode=require can
 * weaken the TLS settings given in code, so TLS is configured only in code.
 */
export function stripSslMode(connectionString: string): string {
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  url.searchParams.delete("sslrootcert");
  return url.toString();
}

export async function openSupabaseDatabase(connectionString: string, caPath = process.env.SUPABASE_CA_CERT_PATH): Promise<SqlClient> {
  const ssl = supabaseSslConfig(caPath);
  const client = new Client({ connectionString: stripSslMode(connectionString), ssl });
  await client.connect();
  return {
    query: async <T>(text: string, params?: unknown[]) => {
      const result = await client.query(text, params);
      return { rows: result.rows as T[] };
    },
    exec: async (sql: string) => {
      await client.query(sql);
    },
    close: async () => {
      await client.end();
    },
  };
}

/**
 * Reads KEY=VALUE lines from a local file into process.env without overriding values
 * already set. Values are never printed.
 */
export function loadLocalEnv(file: string, root = process.cwd()): void {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    if (process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}
