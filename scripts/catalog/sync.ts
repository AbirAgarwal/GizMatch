/**
 * Reconciliation of variants and prices. Used by load.ts inside its transaction.
 *
 *  - Variants are matched on a configuration key derived from the label. The stable UUID is
 *    the identity: a matched variant keeps its id. A variant the JSON drops is retired (kept,
 *    with retired_at set), never deleted. A verified variant the JSON drops is a conflict.
 *  - Prices are matched on (product, variant, observation date). Verified prices are never
 *    changed by an import: an import that would change one is refused. Unverified prices
 *    are updated. Prices are history and are never deleted.
 *  - Every change is written to verification_events, which is append-only.
 */
import { randomUUID } from "node:crypto";
import type { Queryable } from "./load";

/**
 * Positions are never negative (a database check requires position >= 0). Live rows are moved
 * temporarily to TEMP_BASE and up, and retired rows sit at RETIRED_BASE and up. Final positions
 * are small, so the three ranges never collide.
 */
export const TEMP_BASE = 1_000_000;
export const RETIRED_BASE = 2_000_000;

export interface VerificationEvent {
  entity_type: "product" | "variant" | "price" | "spec" | "image" | "listing";
  entity_id: string;
  field: string;
  old_value?: string | null;
  new_value?: string | null;
  old_status?: string | null;
  new_status?: string | null;
  note?: string | null;
}

export class ImportConflict extends Error {}

/** Normalised label used as the variant's configuration key. SQL uses the same rule when backfilling. */
export function configurationKey(label: string): string {
  return "label:" + label.trim().replace(/\s+/g, " ").toLowerCase();
}

export interface ParsedLabel {
  ram_gb: number | null;
  storage_gb: number | null;
  parse_status: "parsed_from_label" | "unparsed";
}

/**
 * Reads RAM and storage from labels such as "8GB+128GB". The result is parsed, not verified,
 * so it is stored as parsed_from_label and identity_status stays partial. Anything that does
 * not match is unparsed: unknown stays unknown.
 */
export function parseVariantLabel(label: string): ParsedLabel {
  const match = label.match(/(\d{1,3})\s*GB\s*\+\s*(\d{1,4})\s*(GB|TB)\b/i);
  if (!match) return { ram_gb: null, storage_gb: null, parse_status: "unparsed" };
  const storage = Number(match[2]) * (match[3].toUpperCase() === "TB" ? 1024 : 1);
  return { ram_gb: Number(match[1]), storage_gb: storage, parse_status: "parsed_from_label" };
}

export interface DesiredVariant {
  label: string;
  priceINR: number | null;
  position: number;
}

export interface DesiredProductVariants {
  productId: string;
  seenOn: string;
  variants: DesiredVariant[];
}

interface ExistingVariant {
  id: string;
  product_id: string;
  label: string;
  configuration_key: string;
  verification_status: string;
  retired: boolean;
  position: number;
}

/**
 * Returns a map from `${productId}|${configurationKey}` to the variant's UUID for every desired variant.
 *
 * Positions are unique per product, so the update runs in phases: live rows move to temporary
 * positions, then desired rows take their final positions, then dropped rows are retired.
 */
export async function syncVariants(
  db: Queryable,
  desired: DesiredProductVariants[],
  events: VerificationEvent[]
): Promise<Map<string, string>> {
  const ids = desired.map((d) => d.productId);
  const { rows } = await db.query<ExistingVariant>(
    `select id, product_id, label, configuration_key, verification_status,
            (retired_at is not null) as retired, position
     from public.product_variants where product_id = any($1::uuid[])`,
    [ids]
  );
  const result = new Map<string, string>();

  for (const product of desired) {
    const existing = rows.filter((r) => r.product_id === product.productId);
    const byKey = new Map(existing.map((r) => [r.configuration_key, r]));
    const wantedKeys = new Set(product.variants.map((v) => configurationKey(v.label)));

    // Phase 1: live rows move out of the way.
    const live = existing.filter((r) => !r.retired);
    for (const [index, row] of live.entries()) {
      await db.query("update public.product_variants set position = $2 where id = $1", [row.id, TEMP_BASE + index]);
    }

    // Phase 2: desired rows take their final positions.
    for (const variant of product.variants) {
      const key = configurationKey(variant.label);
      const current = byKey.get(key);
      const parsed = parseVariantLabel(variant.label);
      if (!current) {
        const id = randomUUID();
        await db.query(
          `insert into public.product_variants (id, product_id, position, label, configuration_key,
             ram_gb, storage_gb, parse_status, last_seen_on)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [id, product.productId, variant.position, variant.label, key, parsed.ram_gb, parsed.storage_gb,
            parsed.parse_status, product.seenOn]
        );
        events.push({ entity_type: "variant", entity_id: id, field: "created", new_value: variant.label });
        result.set(`${product.productId}|${key}`, id);
        continue;
      }
      if (current.verification_status === "verified") {
        // A verified variant that was retired cannot be revived here: clearing retired_at is a change
        // to a verified row, which the database refuses. Stop with a conflict rather than record a
        // "retired -> active" change that did not happen.
        if (current.retired) {
          throw new ImportConflict(
            `Verified variant "${variant.label}" of product ${product.productId} was retired and is listed again. Resolve it by hand; nothing was written.`
          );
        }
        // Verified identity is never rewritten. Only the position and the last-seen date move.
        await db.query("update public.product_variants set position = $2, last_seen_on = $3 where id = $1",
          [current.id, variant.position, product.seenOn]);
      } else {
        await db.query(
          `update public.product_variants
           set position = $2, label = $3, ram_gb = $4, storage_gb = $5, parse_status = $6,
               last_seen_on = $7, retired_at = null, updated_at = now()
           where id = $1`,
          [current.id, variant.position, variant.label, parsed.ram_gb, parsed.storage_gb, parsed.parse_status, product.seenOn]
        );
      }
      if (current.retired) {
        // Only reached for an unverified variant: its retired_at was cleared by the update above.
        events.push({ entity_type: "variant", entity_id: current.id, field: "retired_at", old_value: "retired", new_value: "active" });
      }
      result.set(`${product.productId}|${key}`, current.id);
    }

    // Phase 3: live rows the JSON no longer lists are retired, not deleted.
    let nextRetired = Math.max(RETIRED_BASE - 1, ...existing.filter((r) => r.retired).map((r) => r.position)) + 1;
    for (const row of live) {
      if (wantedKeys.has(row.configuration_key)) continue;
      if (row.verification_status === "verified") {
        throw new ImportConflict(
          `Verified variant "${row.label}" of product ${product.productId} is missing from the JSON. Resolve it by hand; nothing was written.`
        );
      }
      await db.query("update public.product_variants set position = $2, retired_at = now() where id = $1", [row.id, nextRetired]);
      events.push({ entity_type: "variant", entity_id: row.id, field: "retired_at", old_value: "active", new_value: "retired" });
      nextRetired += 1;
    }
  }
  return result;
}

export interface DesiredPrice {
  product_id: string;
  variant_id: string | null;
  amount: number | null;
  price_status: "verified" | "estimated" | "sample" | "unavailable";
  observed_on: string;
}

interface ExistingPrice {
  id: string;
  product_id: string;
  variant_id: string | null;
  amount: number | null;
  price_status: string;
  observed_on: string;
}

const priceKey = (p: { product_id: string; variant_id: string | null; observed_on: string }) =>
  `${p.product_id}|${p.variant_id ?? ""}|${p.observed_on}`;

/** Inserts missing prices and updates unverified ones. Refuses to change a verified price. */
export async function syncPrices(db: Queryable, desired: DesiredPrice[], events: VerificationEvent[]): Promise<void> {
  const productIds = [...new Set(desired.map((p) => p.product_id))];
  const { rows } = await db.query<ExistingPrice>(
    `select id, product_id, variant_id, amount::float8 as amount, price_status, observed_on::text as observed_on
     from public.prices where product_id = any($1::uuid[]) and retailer_id is null`,
    [productIds]
  );
  const existing = new Map(rows.map((r) => [priceKey(r), r]));

  for (const price of desired) {
    const current = existing.get(priceKey(price));
    if (!current) {
      const { rows: inserted } = await db.query<{ id: string }>(
        `insert into public.prices (product_id, variant_id, amount, price_status, observed_on)
         values ($1, $2, $3, $4, $5) returning id`,
        [price.product_id, price.variant_id, price.amount, price.price_status, price.observed_on]
      );
      events.push({ entity_type: "price", entity_id: inserted[0].id, field: "created",
        new_value: price.amount === null ? null : String(price.amount), new_status: price.price_status });
      continue;
    }
    const same = current.amount === price.amount && current.price_status === price.price_status;
    if (same) continue;
    if (current.price_status === "verified") {
      throw new ImportConflict(
        `A verified price for product ${price.product_id} (observed ${price.observed_on}) would be replaced by an unverified import. Nothing was written.`
      );
    }
    await db.query("update public.prices set amount = $2, price_status = $3 where id = $1",
      [current.id, price.amount, price.price_status]);
    events.push({ entity_type: "price", entity_id: current.id, field: "amount",
      old_value: current.amount === null ? null : String(current.amount), new_value: price.amount === null ? null : String(price.amount),
      old_status: current.price_status, new_status: price.price_status });
  }
}

/** Writes the collected history rows in one statement. Reviewer is the importer. */
export async function flushEvents(db: Queryable, events: VerificationEvent[]): Promise<void> {
  if (events.length === 0) return;
  await db.query(
    `insert into public.verification_events (entity_type, entity_id, field, old_value, new_value,
       old_status, new_status, reviewer, note)
     select entity_type, entity_id, field, old_value, new_value, old_status, new_status, 'importer', note
     from jsonb_to_recordset($1::jsonb) as x(entity_type text, entity_id uuid, field text, old_value text,
       new_value text, old_status text, new_status text, note text)`,
    [JSON.stringify(events)]
  );
}
