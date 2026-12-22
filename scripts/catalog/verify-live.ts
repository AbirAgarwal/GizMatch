/**
 * Verifies a live Supabase project against the repository catalogue. Read-only except for a
 * storage round trip, which uploads one tiny probe image with the service role and removes
 * it again. The probes that check write refusal never change any row. The round trip runs only
 * with --storage-probe.
 *
 *   npm run catalog:verify
 *   npm run catalog:verify -- --storage-probe   (writes to the live project)
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and optionally
 * SUPABASE_SERVICE_ROLE_KEY for the storage round trip, from .env.supabase.local.
 * No secret is printed.
 */
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv, supabaseOrigin } from "./db";
import { loadValidatedCatalog } from "./model";
import { diffProducts, publicScope } from "./parity";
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
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ? supabaseOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL) : undefined;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.supabase.example).");
    process.exitCode = 1;
    return;
  }
  const base = url.replace(/\/$/, "");
  const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const expected = publicScope(loadValidatedCatalog().canonical);

  // 1. Read parity through the public API (row-level security applies). The expected side is the
  //    public projection of the JSON: unverified prices, legacy images and retailer scores are absent.
  const readPublic = async () => {
    const { data, error } = await anon.from("catalog_products").select("product, position").order("position").range(0, 9999);
    if (error) throw new Error(error.message);
    // Reviewed (approved) images are managed outside the JSON, so they are left out, as in readCatalogRead.
    return (data ?? []).map((r) => {
      const p = r.product as Product;
      return { ...p, images: p.images.filter((i) => i.reviewStatus !== "approved") };
    });
  };
  const parityOf = (actual: Product[]) => diffProducts(expected, actual);
  try {
    const actual = await readPublic();
    record("public read returns all published products", actual.length === expected.length,
      `${actual.length} of ${expected.length}`);
    const differences = parityOf(actual);
    record("public read matches the repository catalogue field by field", differences.length === 0,
      differences.length ? `${differences.length} differences, first: ${differences[0].productId}.${differences[0].field}` : "");
  } catch (error) {
    record("public read of catalog_products", false, error instanceof Error ? error.message : String(error));
  }

  // 2. Anonymous writes are refused. Each probe targets a REAL product row. A probe passes only if
  //    the server refused it (401/403 with a permission message), or it returned an empty result
  //    with HTTP 200 and the row is unchanged afterwards. HTTP 204 alone proves nothing.
  const writeProbes: { name: string; method: string; path: string; body?: unknown; expectZero: boolean }[] = [
    { name: "anon insert into products", method: "POST", path: "/rest/v1/products", expectZero: false,
      body: { legacy_id: "NOT-VALID-PROBE", slug: "x", brand_id: "apple", category_id: "smartphones", name: "x", model: "x", overview: "x", status: "unknown", launched_on: "2024-01-01", source_name: "x", data_compiled_on: "2024-01-01", catalogue_position: 99999 } },
    { name: "anon update products", method: "PATCH", path: "/rest/v1/products?legacy_id=eq.apple-iphone-16", expectZero: true, body: { name: "PROBE - must not be stored" } },
    { name: "anon delete products", method: "DELETE", path: "/rest/v1/products?legacy_id=eq.apple-iphone-16", expectZero: true },
    { name: "anon update prices", method: "PATCH", path: "/rest/v1/prices?amount=gt.0", expectZero: true, body: { amount: 1 } },
  ];
  for (const probe of writeProbes) {
    const response = await fetch(base + probe.path, {
      method: probe.method,
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=representation" },
      body: probe.body === undefined ? undefined : JSON.stringify(probe.body),
    });
    const text = await response.text();
    const refused = (response.status === 401 || response.status === 403) && /permission denied|row-level security|not allowed|unauthori/i.test(text);
    const changedNothing = probe.expectZero && response.ok && text.trim() === "[]";
    record(`${probe.name} is refused`, refused || changedNothing, `HTTP ${response.status} ${text.slice(0, 160)}`);
  }
  try {
    const after = parityOf(await readPublic());
    record("catalogue is unchanged after the anonymous write probes", after.length === 0,
      after.length ? `${after.length} differences` : "");
  } catch (error) {
    record("catalogue is unchanged after the anonymous write probes", false, error instanceof Error ? error.message : String(error));
  }

  // 3. Storage. A pending object must be unreachable by URL and by listing; an approved object must
  //    be readable; anonymous users must not upload, replace or delete.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const stamp = Date.now();
  const pendingPath = `__verify__/pending-${stamp}.png`;
  const approvedPath = `__verify__/approved-${stamp}.png`;
  // The storage round trip writes to the live project. It runs only when asked for explicitly, so a
  // service key left in the environment cannot trigger a write by accident.
  const storageProbe = process.argv.includes("--storage-probe");
  if (!serviceKey || !storageProbe) {
    record("storage checks", false, serviceKey ? "not run: pass --storage-probe to write and remove one probe object" : "SUPABASE_SERVICE_ROLE_KEY not set; storage was not tested");
  } else {
    const service = { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "image/png" };
    const put = (bucket: string, path: string) =>
      fetch(`${base}/storage/v1/object/${bucket}/${path}`, { method: "POST", headers: service, body: PROBE_PNG });
    const pendingUp = await put("product-images-pending", pendingPath);
    const approvedUp = await put("product-images", approvedPath);
    record("service role stores a pending probe in the private bucket", pendingUp.ok, `HTTP ${pendingUp.status}`);
    record("service role stores an approved probe in the public bucket", approvedUp.ok, `HTTP ${approvedUp.status}`);

    if (approvedUp.ok) {
      const read = await fetch(`${base}/storage/v1/object/public/product-images/${approvedPath}`);
      record("anonymous read of an approved image succeeds", read.ok, `HTTP ${read.status}`);
    }
    if (pendingUp.ok) {
      const viaPublicUrl = await fetch(`${base}/storage/v1/object/public/product-images-pending/${pendingPath}`);
      record("pending image is not reachable by public URL", !viaPublicUrl.ok, `HTTP ${viaPublicUrl.status}`);
      const viaAuthPath = await fetch(`${base}/storage/v1/object/product-images-pending/${pendingPath}`, {
        headers: { apikey: key, authorization: `Bearer ${key}` },
      });
      record("pending image is not readable with the publishable key", !viaAuthPath.ok, `HTTP ${viaAuthPath.status}`);
    }

    const anonHeaders = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
    const list = await fetch(`${base}/storage/v1/object/list/product-images`, {
      method: "POST", headers: anonHeaders, body: JSON.stringify({ prefix: "", limit: 100 }),
    });
    const listText = await list.text();
    record("anonymous listing of product-images is refused or empty", !list.ok || listText.trim() === "[]", `HTTP ${list.status}`);

    const anonUpload = await fetch(`${base}/storage/v1/object/product-images/__verify__/anon-${stamp}.png`, {
      method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "image/png" }, body: PROBE_PNG,
    });
    record("anonymous upload to product-images is refused", !anonUpload.ok, `HTTP ${anonUpload.status}`);

    const anonReplace = await fetch(`${base}/storage/v1/object/product-images/${approvedPath}`, {
      method: "PUT", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "image/png" }, body: PROBE_PNG,
    });
    record("anonymous replace of an approved image is refused", !anonReplace.ok, `HTTP ${anonReplace.status}`);

    await fetch(`${base}/storage/v1/object/product-images/${approvedPath}`, { method: "DELETE", headers: anonHeaders });
    const stillThere = await fetch(`${base}/storage/v1/object/public/product-images/${approvedPath}`);
    record("anonymous delete of an approved image is refused", stillThere.ok, `HTTP ${stillThere.status}`);

    for (const [bucket, path] of [["product-images", approvedPath], ["product-images-pending", pendingPath]] as const) {
      await fetch(`${base}/storage/v1/object/${bucket}/${path}`, { method: "DELETE", headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` } });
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
