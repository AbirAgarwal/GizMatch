/**
 * libpq settings for the backup tools (pg_dump and psql). Kept in its own module so tests can import
 * it without starting the backup command-line program.
 */
import fs from "node:fs";

/**
 * Connection details as environment variables. The password is read from the URL here and handed to
 * the child process in its environment, not on its command line. TLS is always verified against the
 * CA file: sslmode=verify-full. Nothing here disables verification.
 */
export function libpqEnv(connectionString: string, caPath: string | undefined): Record<string, string> {
  if (!caPath) throw new Error("SUPABASE_CA_CERT_PATH is not set. The backup tools will not connect without certificate verification.");
  if (!fs.existsSync(caPath)) throw new Error(`SUPABASE_CA_CERT_PATH points to a missing file: ${caPath}`);
  const u = new URL(connectionString);
  return {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres",
    PGSSLMODE: "verify-full",
    PGSSLROOTCERT: caPath,
  };
}
