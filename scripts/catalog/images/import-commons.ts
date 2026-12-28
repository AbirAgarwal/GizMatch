/**
 * Imports one Wikimedia Commons file as a repository WebP image.
 *
 * Usage: tsx scripts/catalog/images/import-commons.ts "File:Example.jpg" <product-id> "<alt text>" <output-name>
 *
 * The licence is read from Commons' own metadata for this exact file and must be one the repository accepts
 * (lib/repo-images.ts). Nothing is downloaded or written unless that check passes. The record is appended to
 * src/data/product-images.json with the retrieval date, and the file is written to public/catalogue-images/.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ACCEPTED_LICENCES, type RepoImageRecord, validateRepoImageRecords } from "../../../src/lib/repo-images";

const root = path.resolve(__dirname, "../../..");
const recordsPath = path.join(root, "src/data/product-images.json");
const outDir = path.join(root, "public/catalogue-images");
const USER_AGENT = "GizMatchCatalogueImport/1.0 (repository build tool)";

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#\d+;/g, "").replace(/\s+/g, " ").trim();
}

async function main(): Promise<void> {
  const [title, productId, alt, outputName] = process.argv.slice(2);
  if (!title?.startsWith("File:") || !productId || !alt || !outputName) {
    throw new Error('usage: import-commons.ts "File:Name.jpg" <product-id> "<alt>" <output-name>');
  }
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.search = new URLSearchParams({
    action: "query", titles: title, prop: "imageinfo",
    iiprop: "url|extmetadata|mime", iiurlwidth: "1200", format: "json", formatversion: "2",
  }).toString();
  const body = (await (await fetch(api, { headers: { "User-Agent": USER_AGENT } })).json()) as {
    query?: { pages?: Array<{ imageinfo?: Array<Record<string, any>>; missing?: boolean }> };
  };
  const page = body.query?.pages?.[0];
  const info = page?.imageinfo?.[0];
  if (!info || page?.missing) throw new Error(`Commons file not found: ${title}`);

  const meta = info.extmetadata ?? {};
  const license = String(meta.LicenseShortName?.value ?? "");
  const licenseUrl = ACCEPTED_LICENCES[license];
  if (!licenseUrl) throw new Error(`licence not accepted for ${title}: "${license}"`);
  if (!["image/jpeg", "image/png", "image/webp"].includes(info.mime)) throw new Error(`unsupported type ${info.mime}`);

  const creator = stripHtml(String(meta.Artist?.value ?? meta.Credit?.value ?? ""));
  if (!creator) throw new Error(`creator not recorded for ${title}`);
  const credit = stripHtml(String(meta.Credit?.value ?? ""));
  const fileName = outputName.endsWith(".webp") ? outputName : `${outputName}.webp`;
  const today = new Date().toISOString().slice(0, 10);

  const downloaded = await fetch(info.thumburl ?? info.url, { headers: { "User-Agent": USER_AGENT } });
  if (!downloaded.ok) throw new Error(`download failed: HTTP ${downloaded.status}`);
  const bytes = Buffer.from(await downloaded.arrayBuffer());
  fs.mkdirSync(outDir, { recursive: true });
  await sharp(bytes).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toFile(path.join(outDir, fileName));

  const record: RepoImageRecord = {
    productId,
    file: fileName,
    alt,
    sourceUrl: info.descriptionurl,
    creator,
    license,
    licenseUrl,
    attribution: `${title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "")} by ${creator}, ${license}, via Wikimedia Commons${credit && credit !== creator ? ` (${credit})` : ""}`,
    retrievedOn: today,
    verifiedOn: today,
  };
  const existing = JSON.parse(fs.readFileSync(recordsPath, "utf8").replace(/^\uFEFF/, "")) as RepoImageRecord[];
  const next = [...existing.filter((r) => r.file !== fileName), record];
  const problems = validateRepoImageRecords(next, new Set([productId]), (f) => fs.existsSync(path.join(outDir, f)));
  const own = problems.filter((p) => next[p.index]?.file === fileName);
  if (own.length) {
    fs.rmSync(path.join(outDir, fileName), { force: true });
    throw new Error(`record refused: ${own.map((p) => p.message).join("; ")}`);
  }
  fs.writeFileSync(recordsPath, JSON.stringify(next, null, 2) + "\n");
  console.log(`imported ${fileName} for ${productId} (${license}, ${creator})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
