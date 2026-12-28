import { afterEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { expectDenied, loadedDatabase } from "./harness";

/**
 * Database-level protection of verified rows (migration 20261223000000). These run as the owner,
 * as the importer role, and as a login that is a member of the importer role. Every refusal must
 * come from the database trigger, not from the importer code.
 */

const opened: SqlClient[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

async function fresh(): Promise<SqlClient> {
  const { db } = await loadedDatabase();
  opened.push(db);
  return db;
}

/** Runs one statement as the importer role, then returns to the owner. */
async function asImporter(db: SqlClient, sql: string, params?: unknown[]): Promise<unknown[]> {
  await db.exec("set role gizmatch_importer");
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

/** The message the database raises for a refused statement. Fails the test if the statement succeeds. */
async function refusal(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the database to refuse the statement, but it succeeded");
}

async function variantId(db: SqlClient, legacyId: string, position: number): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = $1 and v.position = $2",
    [legacyId, position]
  );
  return rows[0].id;
}

/** Marks an existing variant verified, as a reviewer would, using the owner role. */
async function markVariantVerified(db: SqlClient, id: string): Promise<void> {
  await db.query(
    "update public.product_variants set verification_status = 'verified', identity_status = 'confirmed', parse_status = 'confirmed' where id = $1",
    [id]
  );
}

const VARIANT_PROTECTED_CHANGES: [string, string][] = [
  ["label", "'renamed'"],
  ["configuration_key", "'label:renamed'"],
  ["ram_gb", "8"],
  ["storage_gb", "256"],
  ["colour", "'black'"],
  ["connectivity", "'5G'"],
  ["processor", "'Test chip'"],
  ["gpu", "'Test gpu'"],
  ["case_size_mm", "40"],
  ["attributes", "'{\"reviewed\": false}'::jsonb"],
  ["retired_at", "now()"],
  ["verification_status", "'unverified'"],
  ["identity_status", "'partial'"],
  ["parse_status", "'unparsed'"],
  ["market_code", "'IN'"],
  ["product_id", "(select id from public.products where legacy_id = 'google-pixel-9')"],
];

describe("verified variants cannot be changed through any role", () => {
  it.each(VARIANT_PROTECTED_CHANGES)("the importer role is refused a change to %s", async (column, value) => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    const before = await db.query<Record<string, unknown>>("select * from public.product_variants where id = $1", [id]);
    const message = await refusal(() =>
      asImporter(db, `update public.product_variants set ${column} = ${value} where id = $1`, [id])
    );
    expect(message).toMatch(/cannot be changed/);
    const after = await db.query<Record<string, unknown>>("select * from public.product_variants where id = $1", [id]);
    expect(after.rows).toEqual(before.rows);
  });

  it("the owner role is refused a change to a protected field too, without the override", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    expect(await refusal(() => db.query("update public.product_variants set label = 'x' where id = $1", [id]))).toMatch(
      /cannot be changed/
    );
  });

  it("a verified variant cannot be deleted by the owner role", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    expect(await refusal(() => db.query("delete from public.product_variants where id = $1", [id]))).toMatch(/cannot be deleted/);
  });

  it("the importer role has no delete privilege on variants at all", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    expect(await refusal(() => asImporter(db, "delete from public.product_variants where id = $1", [id]))).toMatch(
      /permission denied/
    );
  });

  it("the importer may still move a verified variant's position and mark it seen", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await asImporter(db, "update public.product_variants set position = 900, last_seen_on = '2026-12-23' where id = $1", [id]);
    const { rows } = await db.query<{ position: number; last_seen_on: string }>(
      "select position, last_seen_on::text as last_seen_on from public.product_variants where id = $1",
      [id]
    );
    expect(rows[0]).toEqual({ position: 900, last_seen_on: "2026-12-23" });
  });

  it("the importer may still change an unverified variant", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 1);
    await asImporter(db, "update public.product_variants set label = 'Corrected label', ram_gb = 8 where id = $1", [id]);
    const { rows } = await db.query<{ label: string; ram_gb: number }>(
      "select label, ram_gb from public.product_variants where id = $1",
      [id]
    );
    expect(rows[0]).toEqual({ label: "Corrected label", ram_gb: 8 });
  });
});

/** A correction, made the way a curator must make it: audit row, setting, change, in ONE transaction. */
async function curatedCorrection(db: SqlClient, entityId: string, label: string): Promise<void> {
  await db.exec("begin");
  try {
    const { rows } = await db.query<{ id: string }>(
      "insert into public.verification_events (entity_type, entity_id, field, old_value, new_value, reviewer, note) values ('variant', $1, 'label', 'old', $2, 'curator@example.test', 'test correction') returning id",
      [entityId, label]
    );
    await db.query("select set_config('gizmatch.correction_event_id', $1, true)", [rows[0].id]);
    await db.query("update public.product_variants set label = $2 where id = $1", [entityId, label]);
    await db.exec("commit");
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

/** Inserts an audit row for the entity in the CURRENT transaction and points the setting at it. */
async function auditInThisTransaction(db: SqlClient, entityId: string): Promise<void> {
  const { rows } = await db.query<{ id: string }>(
    "insert into public.verification_events (entity_type, entity_id, field, reviewer) values ('variant', $1, 'label', 'curator@example.test') returning id",
    [entityId]
  );
  await db.query("select set_config('gizmatch.correction_event_id', $1, true)", [rows[0].id]);
}

/**
 * Runs one correction as the given role, inside a savepoint, and returns the database's message.
 * The savepoint lets the test keep going after the refusal; the role is always reset.
 */
async function correctionAs(db: SqlClient, role: string | null, id: string): Promise<string> {
  await db.exec("savepoint correction_attempt");
  if (role) await db.exec(`set role ${role}`);
  try {
    await db.query("update public.product_variants set label = 'attempt' where id = $1", [id]);
    return "SUCCEEDED";
  } catch (error) {
    return (error as Error).message;
  } finally {
    await db.exec("rollback to savepoint correction_attempt");
    if (role) await db.exec("reset role");
  }
}

describe("manual correction override: needs curator membership AND an audit row in the same transaction", () => {
  it("the curator can correct a verified variant when the transaction records an audit row for that variant", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await curatedCorrection(db, id, "Owner correction");
    const { rows } = await db.query<{ label: string }>("select label from public.product_variants where id = $1", [id]);
    expect(rows[0].label).toBe("Owner correction");
    const audit = await db.query<{ n: number }>(
      "select count(*)::int n from public.verification_events where entity_id = $1 and new_value = 'Owner correction'",
      [id]
    );
    expect(audit.rows[0].n).toBe(1);
  });

  it("the setting alone is not enough: no audit row, so the correction is refused", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await db.exec("begin");
    try {
      await db.query("select set_config('gizmatch.correction_event_id', gen_random_uuid()::text, true)");
      expect(await correctionAs(db, null, id)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("an audit row from an EARLIER transaction does not authorise a later correction", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    const { rows } = await db.query<{ id: string }>(
      "insert into public.verification_events (entity_type, entity_id, field, reviewer) values ('variant', $1, 'label', 'curator@example.test') returning id",
      [id]
    );
    await db.exec("begin");
    try {
      await db.query("select set_config('gizmatch.correction_event_id', $1, true)", [rows[0].id]);
      expect(await correctionAs(db, null, id)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("an audit row for a DIFFERENT variant does not authorise this correction", async () => {
    const db = await fresh();
    const target = await variantId(db, "apple-iphone-16", 0);
    const other = await variantId(db, "apple-iphone-16", 1);
    await markVariantVerified(db, target);
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, other);
      expect(await correctionAs(db, null, target)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("the importer role cannot correct, even with a valid audit row in the same transaction", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, id);
      expect(await correctionAs(db, "gizmatch_importer", id)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("an ordinary login (not a curator) cannot correct, even with the setting and an audit row", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await db.exec("create role probe_ordinary login");
    await db.exec("grant select, update on public.product_variants to probe_ordinary");
    await db.exec("create policy probe_ordinary_select on public.product_variants for select to probe_ordinary using (true)");
    await db.exec("create policy probe_ordinary_update on public.product_variants for update to probe_ordinary using (true) with check (true)");
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, id);
      // Refused either by the check (cannot be changed) or before it, for lack of EXECUTE (permission denied).
      expect(await correctionAs(db, "probe_ordinary", id)).toMatch(/cannot be changed|permission denied for function verified_change_allowed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("a login that is both a curator and an importer is still refused: the importer check wins", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await db.exec("create role probe_both login");
    await db.exec("grant gizmatch_importer, gizmatch_curator to probe_both");
    await db.exec("grant select, update on public.product_variants to probe_both");
    await db.exec("create policy probe_both_select on public.product_variants for select to probe_both using (true)");
    await db.exec("create policy probe_both_update on public.product_variants for update to probe_both using (true) with check (true)");
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, id);
      expect(await correctionAs(db, "probe_both", id)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("override hardening: execute rights, indirect importer membership and transaction_id", () => {
  it("no ordinary role, anon or authenticated, can call the override check directly", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    const denied = await expectDenied(db, "anon", "select public.verified_change_allowed($1::uuid, 'gizmatch_curator')", [id]);
    expect(denied).toMatch(/permission denied/);
    const denied2 = await expectDenied(db, "authenticated", "select public.verified_change_allowed($1::uuid, 'gizmatch_curator')", [id]);
    expect(denied2).toMatch(/permission denied/);
    const { rows } = await db.query<{ anon: boolean; auth: boolean; pub: boolean }>(
      `select has_function_privilege('anon','public.verified_change_allowed(uuid,name)','EXECUTE') as anon,
              has_function_privilege('authenticated','public.verified_change_allowed(uuid,name)','EXECUTE') as auth,
              has_function_privilege('public','public.verified_change_allowed(uuid,name)','EXECUTE') as pub`
    );
    expect(rows[0]).toEqual({ anon: false, auth: false, pub: false });
  });

  it("a curator that reaches the importer role THROUGH ANOTHER ROLE is still refused", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await markVariantVerified(db, id);
    await db.exec("create role probe_chain_group nologin");
    await db.exec("grant gizmatch_importer to probe_chain_group");
    await db.exec("create role probe_chain login");
    await db.exec("grant gizmatch_curator, probe_chain_group to probe_chain");
    await db.exec("grant select, update on public.product_variants to probe_chain");
    await db.exec("create policy probe_chain_select on public.product_variants for select to probe_chain using (true)");
    await db.exec("create policy probe_chain_update on public.product_variants for update to probe_chain using (true) with check (true)");
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, id);
      expect(await correctionAs(db, "probe_chain", id)).toMatch(/cannot be changed/);
    } finally {
      await db.exec("rollback");
    }
  });

  it("the override check itself returns false for a curator that is also an importer through a group", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await db.exec("create role probe_chain2_group nologin");
    await db.exec("grant gizmatch_importer to probe_chain2_group");
    await db.exec("create role probe_chain2 login");
    await db.exec("grant gizmatch_curator, probe_chain2_group to probe_chain2");
    await db.exec("begin");
    try {
      await auditInThisTransaction(db, id);
      const { rows } = await db.query<{ ok: boolean }>(
        "select public.verified_change_allowed($1::uuid, 'probe_chain2') as ok", [id]
      );
      expect(rows[0].ok).toBe(false);
    } finally {
      await db.exec("rollback");
    }
  });

  it("a curator cannot supply transaction_id: the column is set only by its default", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    await db.exec("create role probe_curator_only login");
    await db.exec("grant gizmatch_curator to probe_curator_only");
    await db.exec("set role probe_curator_only");
    try {
      const denied = await db.query(
        "insert into public.verification_events (entity_type, entity_id, field, reviewer, transaction_id) values ('variant', $1, 'label', 'x', pg_current_xact_id())",
        [id]
      ).then(() => "SUCCEEDED", (e: Error) => e.message);
      expect(denied).toMatch(/permission denied/);
      // The same insert without transaction_id is allowed: the default supplies it.
      await db.query("insert into public.verification_events (entity_type, entity_id, field, reviewer) values ('variant', $1, 'label', 'x')", [id]);
    } finally {
      await db.exec("reset role");
    }
  });

  it("the importer role cannot supply transaction_id either", async () => {
    const db = await fresh();
    const id = await variantId(db, "apple-iphone-16", 0);
    const denied = await db.exec("set role gizmatch_importer").then(async () => {
      try {
        await db.query(
          "insert into public.verification_events (entity_type, entity_id, field, reviewer, transaction_id) values ('variant', $1, 'label', 'importer', pg_current_xact_id())",
          [id]
        );
        return "SUCCEEDED";
      } catch (e) {
        return (e as Error).message;
      } finally {
        await db.exec("reset role");
      }
    });
    expect(denied).toMatch(/permission denied/);
  });
});

const PRICE_PROTECTED_CHANGES: [string, string][] = [
  ["amount", "1"],
  ["price_status", "'estimated'"],
  ["observed_on", "'2020-01-01'"],
  ["variant_id", "(select v.id from public.product_variants v join public.products p on p.id = v.product_id where p.legacy_id = 'apple-iphone-16' and v.position = 1)"],
  ["retailer_id", "'amazon-in'"],
  ["region", "'US'"],
  ["source_id", "(select id from public.sources order by url desc limit 1)"],
];

/** A verified price for the base product, with a source, inserted by the owner. */
async function verifiedPrice(db: SqlClient): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.prices (product_id, variant_id, retailer_id, region, amount, price_status, observed_on, source_id)
     select p.id, null, null, 'IN', 79900, 'verified', '2026-12-01', (select id from public.sources order by url limit 1)
     from public.products p where p.legacy_id = 'apple-iphone-16'
     returning id`
  );
  return rows[0].id;
}

describe("verified prices cannot be rewritten or removed", () => {
  it.each(PRICE_PROTECTED_CHANGES)("the importer role is refused a change to %s", async (column, value) => {
    const db = await fresh();
    const id = await verifiedPrice(db);
    const message = await refusal(() => asImporter(db, `update public.prices set ${column} = ${value} where id = $1`, [id]));
    expect(message).toMatch(/cannot be changed/);
    const { rows } = await db.query<{ amount: string; price_status: string; observed_on: string }>(
      "select amount::text, price_status, observed_on::text from public.prices where id = $1",
      [id]
    );
    expect(rows[0]).toEqual({ amount: "79900.00", price_status: "verified", observed_on: "2026-12-01" });
  });

  it("the owner role is refused a change to a verified price without the override", async () => {
    const db = await fresh();
    const id = await verifiedPrice(db);
    expect(await refusal(() => db.query("update public.prices set amount = 1 where id = $1", [id]))).toMatch(/cannot be changed/);
  });

  it("a verified price cannot be deleted, and the importer role has no delete on prices", async () => {
    const db = await fresh();
    const id = await verifiedPrice(db);
    expect(await refusal(() => db.query("delete from public.prices where id = $1", [id]))).toMatch(/cannot be deleted/);
    expect(await refusal(() => asImporter(db, "delete from public.prices where id = $1", [id]))).toMatch(/permission denied/);
  });

  it("the importer may still update an unverified price (history is only frozen once verified)", async () => {
    const db = await fresh();
    await db.query(`insert into public.prices (product_id, region, currency, amount, price_status, observed_on) select id, 'IN', 'INR', 79900, 'sample', '2026-12-01' from public.products where legacy_id = 'apple-iphone-16'`);
    const rows = await asImporter(
      db,
      "update public.prices set amount = 1234.00 where price_status <> 'verified' and amount is not null returning id"
    );
    expect(rows.length).toBeGreaterThan(0);
  });
});
