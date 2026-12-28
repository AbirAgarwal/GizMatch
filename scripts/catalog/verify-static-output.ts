/**
 * Runs after `next build` (npm's postbuild). Walks the build output (prerendered pages and static assets)
 * and the public folder, and fails the build if it publishes anything
 * the catalogue safety rules forbid. See static-output.ts for the list.
 *
 * The allowed prices are read from the generated snapshot (src/generated/catalog.snapshot.json),
 * which is already limited to verified prices. A snapshot with no verified prices allows none.
 */
import fs from "node:fs";
import path from "node:path";
import { scanStaticOutput, type OutputFile } from "./static-output";
import { repoImageRecords, validateRepoImageRecords } from "../../src/lib/repo-images";

// Since the move to a full-stack deployment there is no out/ folder. These are the folders that ship.
const OUTPUT_ROOTS = [
  path.join(process.cwd(), ".next", "server", "app"),
  path.join(process.cwd(), ".next", "static"),
  path.join(process.cwd(), "public"),
];
const SNAPSHOT = path.join(process.cwd(), "src", "generated", "catalog.snapshot.json");
const BINARY = /\.(png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|otf|eot|mp4|webm|pdf|zip|gz)$/i;

function walk(dir: string, base = dir): OutputFile[] {
  const files: OutputFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full, base));
      continue;
    }
    const rel = path.relative(base, full).split(path.sep).join("/");
    const text = BINARY.test(entry.name) ? null : fs.readFileSync(full, "utf8");
    files.push({ path: rel, text });
  }
  return files;
}

function verifiedPricesFromSnapshot(): number[] {
  if (!fs.existsSync(SNAPSHOT)) throw new Error("Snapshot not found; run the build (or catalog:export) first.");
  const data = JSON.parse(fs.readFileSync(SNAPSHOT, "utf8")) as {
    products: { priceStatus: string; startingPriceINR: number | null; variants: { priceINR: number | null }[] }[];
  };
  const prices: number[] = [];
  for (const p of data.products) {
    if (p.priceStatus === "verified" && p.startingPriceINR !== null) prices.push(p.startingPriceINR);
    for (const v of p.variants) if (p.priceStatus === "verified" && v.priceINR !== null) prices.push(v.priceINR);
  }
  return prices;
}

function main(): void {
  const missing = OUTPUT_ROOTS.filter((dir) => !fs.existsSync(dir));
  if (missing.length > 0) throw new Error("Build output not found; run the build first: " + missing.join(", "));
  const files = OUTPUT_ROOTS.flatMap((dir) => walk(dir));
  const registry = repoImageRecords();
  const productIds = new Set<string>((JSON.parse(fs.readFileSync(SNAPSHOT, "utf8")) as { products: { id: string }[] }).products.map((p) => p.id));
  const registryProblems = validateRepoImageRecords(registry, productIds, (f) => fs.existsSync(path.join(process.cwd(), "public", "catalogue-images", f)));
  const allowedImages = registry.map((r) => `catalogue-images/${r.file}`);
  const violations = [
    ...registryProblems.map((p) => `image registry: record ${p.index} ${p.message}`),
    ...scanStaticOutput(files, verifiedPricesFromSnapshot(), allowedImages),
  ];
  if (violations.length) {
    console.error(`Static output refused (${violations.length} problem(s)):`);
    for (const v of violations.slice(0, 50)) console.error(`  - ${v}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Build output checked: ${files.length} files, no forbidden material.`);
}

main();
