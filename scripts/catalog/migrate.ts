/**
 * Applies SQL migrations in filename order. Each migration runs in its own transaction
 * and is recorded in supabase_migrations.schema_migrations, the same table the Supabase
 * CLI uses, so the CLI can take over later. Already-applied migrations are skipped.
 */
import fs from "node:fs";
import path from "node:path";
import type { SqlClient } from "./db";

export const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

export function listMigrations(dir = MIGRATIONS_DIR): { version: string; name: string; file: string }[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => {
      const match = file.match(/^(\d{14})_(.+)\.sql$/);
      if (!match) throw new Error(`Migration file name must look like 20261221000000_name.sql: ${file}`);
      return { version: match[1], name: match[2], file: path.join(dir, file) };
    });
}

export async function migrate(db: SqlClient, dir = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      name text,
      statements text[]
    );
  `);
  const { rows: applied } = await db.query<{ version: string }>(
    "select version from supabase_migrations.schema_migrations"
  );
  const done = new Set(applied.map((r) => r.version));
  const ran: string[] = [];

  for (const migration of listMigrations(dir)) {
    if (done.has(migration.version)) continue;
    const sql = fs.readFileSync(migration.file, "utf8");
    await db.exec("begin");
    try {
      await db.exec(sql);
      await db.query(
        "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
        [migration.version, migration.name, [sql]]
      );
      await db.exec("commit");
    } catch (error) {
      await db.exec("rollback");
      throw new Error(`Migration ${migration.file} failed: ${(error as Error).message}`);
    }
    ran.push(`${migration.version}_${migration.name}`);
  }
  return ran;
}
