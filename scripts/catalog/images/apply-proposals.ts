/**
 * Applies reviewed image proposals to the repository.
 *
 *   tsx scripts/catalog/images/apply-proposals.ts <proposal.json>              dry run: validates and prints the plan
 *   tsx scripts/catalog/images/apply-proposals.ts <proposal.json> --apply      writes files and registry records
 *   tsx scripts/catalog/images/apply-proposals.ts <proposal.json> --apply --open-pr
 *                                             also branches, commits, pushes and opens a pull request (never merged)
 *   tsx scripts/catalog/images/apply-proposals.ts reject <proposal-id> <product-id> "<reason>"
 *
 * A proposal file holds one proposal or an array of them, as exported from the admin. Nothing is written
 * unless --apply is given, and nothing is merged. Downloads are limited to the allowed hosts, follow no redirects,
 * stop at the size limit, and must be JPEG, PNG or WebP by their bytes. Images are re-encoded to WebP, which
 * drops the metadata, and are resized to at most 1200 px wide.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { type RepoImageRecord, validateRepoImageRecords } from "../../../src/lib/repo-images";
import {
  applyChange, imageStatus, MAX_UPLOAD_BYTES, PROPOSAL_SCHEMA, sniffImageType, validateImageDimensions,
  validateRemoveChange, type ImageProposal, type ProposalChange, type ReviewLogEntry, validateAddChange, validateProductId,
  validateReorderChange,
} from "../../../src/lib/image-proposals";

const root = path.resolve(__dirname, "../../..");
const recordsPath = path.join(root, "src/data/product-images.json");
const logPath = path.join(root, "src/data/image-review-log.json");
const outDir = path.join(root, "public/catalogue-images");
const USER_AGENT = "GizMatchImageProposal/1.0 (repository build tool)";
const TIMEOUT_MS = 20_000;
const MAX_OUTPUT_BYTES = 400 * 1024;

const readJson = <T>(file: string, fallback: T): T =>
  fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as T) : fallback;
const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");

function catalogueProductIds(): Set<string> {
  const dirs = [path.join(root, "src/data/products"), path.join(root, "src/data/phones")];
  const ids = new Set<string>();
  for (const dir of dirs) for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    const j = readJson<unknown>(path.join(dir, f), []);
    const list = Array.isArray(j) ? j : ((j as { products?: { id: string }[] }).products ?? []);
    for (const p of list as { id: string }[]) ids.add(p.id);
  }
  return ids;
}

/** Downloads an allowed image and returns its bytes. Redirects and oversize bodies are refused. */
async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) throw new Error("download is larger than the size limit");
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error("download is larger than the size limit");
  return bytes;
}

/** Converts an approved image to WebP, sized for the page and without metadata. */
async function toWebp(bytes: Buffer): Promise<Buffer> {
  const kind = sniffImageType(new Uint8Array(bytes));
  if (!kind) throw new Error("file is not JPEG, PNG or WebP");
  const meta = await sharp(bytes, { limitInputPixels: 50_000_000 }).metadata();
  const dims = validateImageDimensions(meta.width ?? 0, meta.height ?? 0);
  if (!dims.ok) throw new Error(dims.error);
  let quality = 82;
  let out = await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate().resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality }).toBuffer();
  while (out.length > MAX_OUTPUT_BYTES && quality > 60) {
    quality -= 8;
    out = await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate().resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality }).toBuffer();
  }
  return out;
}

function loadProposals(file: string): ImageProposal[] {
  const j = readJson<unknown>(file, null);
  const list = Array.isArray(j) ? j : [j];
  for (const p of list as ImageProposal[]) {
    if (!p || p.schema !== PROPOSAL_SCHEMA || !p.change) throw new Error(`not an image proposal: ${file}`);
  }
  return list as ImageProposal[];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "reject") {
    const [, proposalId, productId, reason] = args;
    if (!proposalId || !productId || !reason) throw new Error('usage: reject <proposal-id> <product-id> "<reason>"');
    const log = readJson<ReviewLogEntry[]>(logPath, []);
    log.push({ proposalId, productId, status: "rejected", summary: reason.slice(0, 300), recordedOn: new Date().toISOString().slice(0, 10) });
    writeJson(logPath, log);
    console.log(`recorded rejection of ${proposalId} in src/data/image-review-log.json`);
    return;
  }

  const apply = args.includes("--apply");
  const openPr = args.includes("--open-pr");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) throw new Error("usage: apply-proposals.ts <proposal.json> [--apply] [--open-pr]");
  if (openPr && !apply) throw new Error("--open-pr needs --apply");

  const proposals = loadProposals(file);
  const known = catalogueProductIds();
  let records = readJson<RepoImageRecord[]>(recordsPath, []);
  const log = readJson<ReviewLogEntry[]>(logPath, []);
  const pendingFiles = new Map<string, Buffer>();
  const writtenFiles: string[] = [];
  const planned: string[] = [];

  for (const p of proposals) {
    const change: ProposalChange = p.change;
    const pid = validateProductId(change.productId);
    if (!pid.ok) throw new Error(`${p.proposalId}: ${pid.error}`);
    if (!known.has(change.productId)) throw new Error(`${p.proposalId}: unknown product ${change.productId}`);

    if (change.kind === "add") {
      const check = validateAddChange({ ...change }, new Date().toISOString().slice(0, 10));
      if (!check.ok) throw new Error(`${p.proposalId}: ${check.error}`);
      const bytes = await download(change.imageUrl);
      const size = bytes.length;
      const webp = await toWebp(bytes);
      // The registry names the new file; applyChange appends the record, and the final check confirms the file exists.
      const next = applyChange(records, change, known, () => true);
      if (!next.ok) throw new Error(`${p.proposalId}: ${next.error}`);
      records = next.value;
      pendingFiles.set(records[records.length - 1].file, webp);
      log.push({ proposalId: p.proposalId, productId: change.productId, status: "pending", summary: `add ${change.license} image (${size} bytes downloaded)`, recordedOn: new Date().toISOString().slice(0, 10) });
      planned.push(`add ${change.productId} (${change.license}, ${change.creator})`);
    } else if (change.kind === "remove") {
      const check = validateRemoveChange({ ...change });
      if (!check.ok) throw new Error(`${p.proposalId}: ${check.error}`);
      const next = applyChange(records, change, known, () => true);
      if (!next.ok) throw new Error(`${p.proposalId}: ${next.error}`);
      records = next.value;
      writtenFiles.push(path.join(outDir, change.file));
      planned.push(`remove ${change.file}`);
    } else {
      const check = validateReorderChange({ ...change }, records.filter((r) => r.productId === change.productId).map((r) => r.file));
      if (!check.ok) throw new Error(`${p.proposalId}: ${check.error}`);
      const next = applyChange(records, change, known, () => true);
      if (!next.ok) throw new Error(`${p.proposalId}: ${next.error}`);
      records = next.value;
      planned.push(`reorder ${change.productId}: primary is ${change.files[0]}`);
    }
  }

  const problems = validateRepoImageRecords(records, known, (f) => pendingFiles.has(f) || fs.existsSync(path.join(outDir, f)));
  if (problems.length) throw new Error("registry would be invalid: " + problems.map((p) => p.message).join("; "));
  console.log("Plan:\n  " + planned.join("\n  "));

  if (!apply) {
    console.log("Dry run. Nothing was written. Re-run with --apply to write the files and registry records.");
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, webp] of pendingFiles) fs.writeFileSync(path.join(outDir, name), webp);
  for (const f of writtenFiles) fs.rmSync(f, { force: true });
  writeJson(recordsPath, records);
  writeJson(logPath, log);
  console.log(`Applied ${proposals.length} proposal(s). Registry and files are updated in the working tree.`);
  console.log(`Images now listed as: ${records.map((r) => `${r.file}=${imageStatus(r.file, records)}`).slice(0, 5).join(", ")}`);

  if (openPr) {
    const branch = `image-proposals/${new Date().toISOString().slice(0, 10)}-${proposals[0].proposalId.slice(0, 8)}`;
    const git = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "inherit" });
    git("checkout", "-b", branch);
    git("add", "src/data/product-images.json", "src/data/image-review-log.json", "public/catalogue-images");
    git("commit", "-m", `feat(images): ${planned.length} reviewed image change(s)\n\n${planned.join("\n")}\n\nCo-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`);
    git("push", "-u", "origin", branch);
    execFileSync("gh", ["pr", "create", "--title", `Reviewed image changes (${planned.length})`, "--body", planned.join("\n") + "\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"], { cwd: root, stdio: "inherit" });
    console.log("Pull request opened for review. It has not been merged.");
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
