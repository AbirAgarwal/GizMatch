/**
 * Verifies a live Supabase project against the repository catalogue. Read-only except for a
 * storage round trip, which uploads one tiny probe image with the service role and removes
 * it again. The probes that check write refusal never change any row.
 *
 *   npm run catalog:verify
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and optionally
 * SUPABASE_SERVICE_ROLE_KEY for the storage round trip, from .env.supabase.local.
 * No secret is printed.
 */
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./db";
import { loadValidatedCatalog } from "./model";
import { diffProducts } from "./parity";
import type { Product } from "../../src/types";

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

const checks: Check[] = [];
const record = (name: string, ok: boolean, detail = "") => checks.push({ name, ok, detail });

// A 1x1 PNG, used only for the storage round trip.
const PROBE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

async function main() {
  loadLocalEnv(".env.supabase.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.supabase.example).");
    process.exitCode = 1;
    return;
  }
  const base = url.replace(/\/$/, "");
  const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const expected = loadValidatedCatalog().canonical;

  // 1. Read parity through the public API (row-level security applies).
  const { data, error } = await anon.from("catalog_products").select("product, position").order("position").range(0, 9999);
  if (error) {
    record("public read of catalog_products", false, error.message);
  } else {
    const actual = (data ?? []).map((r) => r.product as Product);
    record("public read returns all published products", actual.length === expected.length,
      `${actual.length} of ${expected.length}`);
    const differences = diffProducts(expected, actual);
    record("public read matches the repository catalogue field by field", differences.length === 0,
      differences.length ? `${differences.length} differences, first: ${differences[0].productId}.${differences[0].field}` : "");
  }

  // 2. Anonymous writes are refused. Each probe matches no row, so nothing can change.
  const writeProbes: { name: string; method: string; path: string; body?: unknown }[] = [
    { name: "anon insert into products", method: "POST", path: "/rest/v1/products",
      body: { legacy_id: "NOT-VALID-PROBE", slug: "x", brand_id: "apple", category_id: "smartphones", name: "x", model: "x", overview: "x", status: "unknown", launched_on: "2024-01-01", source_name: "x", data_compiled_on: "2024-01-01", catalogue_position: 99999 } },
    { name: "anon update products", method: "PATCH", path: "/rest/v1/products?legacy_id=eq.__no_such_product__", body: { name: "probe" } },
    { name: "anon delete products", method: "DELETE", path: "/rest/v1/products?legacy_id=eq.__no_such_product__" },
    { name: "anon update prices", method: "PATCH", path: "/rest/v1/prices?id=eq.00000000-0000-0000-0000-000000000000", body: { amount: 1 } },
  ];
  for (const probe of writeProbes) {
    const response = await fetch(base + probe.path, {
      method: probe.method,
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=minimal" },
      body: probe.body === undefined ? undefined : JSON.stringify(probe.body),
    });
    const text = await response.text();
    const refused = (response.status === 401 || response.status === 403) && /permission denied|row-level security|not allowed|unauthori/i.test(text);
    const noRowsChanged = response.status === 204 && (probe.method !== "POST");
    record(`${probe.name} is refused`, refused || noRowsChanged, `HTTP ${response.status} ${text.slice(0, 160)}`);
  }

  // 3. Storage: anon can read a public object but cannot upload or delete one.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const probePath = `__verify__/probe-${Date.now()}.png`;
  if (!serviceKey) {
    record("storage round trip", false, "SUPABASE_SERVICE_ROLE_KEY not set; storage was not tested");
  } else {
    const upload = await fetch(`${base}/storage/v1/object/product-images/${probePath}`, {
      method: "POST",
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "image/png", "x-upsert": "true" },
      body: PROBE_PNG,
    });
    record("service role uploads an approved image type", upload.ok, `HTTP ${upload.status}`);
    if (upload.ok) {
      const read = await fetch(`${base}/storage/v1/object/public/product-images/${probePath}`);
      record("anonymous read of a stored image succeeds", read.ok, `HTTP ${read.status}`);

      const anonUpload = await fetch(`${base}/storage/v1/object/product-images/__verify__/anon-${Date.now()}.png`, {
        method: "POST",
        headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "image/png" },
        body: PROBE_PNG,
      });
      record("anonymous upload to product-images is refused", !anonUpload.ok, `HTTP ${anonUpload.status}`);

      const anonDelete = await fetch(`${base}/storage/v1/object/product-images/${probePath}`, {
        method: "DELETE",
        headers: { apikey: key, authorization: `Bearer ${key}` },
      });
      const stillThere = await fetch(`${base}/storage/v1/object/public/product-images/${probePath}`);
      record("anonymous delete of a stored image is refused", stillThere.ok, `delete HTTP ${anonDelete.status}`);

      await fetch(`${base}/storage/v1/object/product-images/${probePath}`, {
        method: "DELETE",
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
      });
    }
  }

  for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.detail ? `  (${c.detail})` : ""}`);
  const failed = checks.filter((c) => !c.ok).length;
  console.log(failed === 0 ? `All ${checks.length} checks passed.` : `${failed} of ${checks.length} checks failed.`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
