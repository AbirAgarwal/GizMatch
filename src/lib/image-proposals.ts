/**
 * Image change proposals.
 *
 * The deployed admin never writes repository files. It validates a requested change with these rules and
 * exports it as a proposal file. A developer applies reviewed proposals locally with
 * scripts/catalog/images/apply-proposals.ts, which opens a pull request. Nothing here touches the filesystem
 * or the network, so every rule can be tested directly.
 */
import { ACCEPTED_LICENCES, type RepoImageRecord, validateRepoImageRecords } from "./repo-images";

export const PROPOSAL_SCHEMA = "gizmatch.image-proposal/1";
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
export const MIN_IMAGE_WIDTH = 800;
export const MAX_INPUT_PIXELS = 50_000_000;

/** Hosts a proposal may download from. Other hosts are refused, so a submitted URL cannot point at arbitrary content. */
export const IMAGE_HOSTS = ["upload.wikimedia.org"] as const;

/** Wikimedia Commons file pages are the only accepted evidence pages for a licence claim. */
export const EVIDENCE_HOSTS = ["commons.wikimedia.org"] as const;

const SLUG = /^[a-z0-9][a-z0-9-]{1,79}$/;
const FILE = /^[a-z0-9][a-z0-9-]*\.webp$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE_PATH = /\.(jpe?g|png|webp)$/i;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type ProposalChange =
  | { kind: "add"; productId: string; imageUrl: string; sourceUrl: string; creator: string; license: string;
      licenseUrl: string; attribution: string; alt: string; verifiedOn: string; evidenceNote: string }
  | { kind: "remove"; productId: string; file: string; reason: string }
  | { kind: "reorder"; productId: string; files: string[] };

export interface ImageProposal {
  schema: typeof PROPOSAL_SCHEMA;
  proposalId: string;
  createdOn: string;
  change: ProposalChange;
}

/** Reads a string field and returns it trimmed. Rejects other types and control characters. */
function text(value: unknown, min: number, max: number, label: string): Result<string> {
  if (typeof value !== "string") return { ok: false, error: `${label} must be text` };
  const v = value.trim();
  if (v.length < min || v.length > max) return { ok: false, error: `${label} must be ${min}-${max} characters` };
  if (/[\u0000-\u001f\u007f]/.test(v)) return { ok: false, error: `${label} contains control characters` };
  return { ok: true, value: v };
}

export function validateProductId(value: unknown): Result<string> {
  if (typeof value !== "string" || !SLUG.test(value)) return { ok: false, error: "product id is not valid" };
  return { ok: true, value };
}

/** An image address the proposal may download: https, an allowed host, an image path, no credentials or port. */
export function validateImageUrl(value: unknown): Result<string> {
  if (typeof value !== "string" || value.length > 500) return { ok: false, error: "image URL is missing or too long" };
  let url: URL;
  try { url = new URL(value); } catch { return { ok: false, error: "image URL is not a valid address" }; }
  if (url.protocol !== "https:") return { ok: false, error: "image URL must use https" };
  if (url.username || url.password) return { ok: false, error: "image URL must not contain credentials" };
  if (url.port) return { ok: false, error: "image URL must not set a port" };
  if (!(IMAGE_HOSTS as readonly string[]).includes(url.hostname)) {
    return { ok: false, error: `image host must be one of: ${IMAGE_HOSTS.join(", ")}` };
  }
  // Check the raw text too: the parser has already resolved "..", so a traversal attempt would look clean otherwise.
  if (/\.\.|%2e|%2f|%5c|\\/i.test(value)) return { ok: false, error: "image URL must not contain path traversal" };
  if (!IMAGE_PATH.test(url.pathname)) return { ok: false, error: "image URL must point at a .jpg, .png or .webp file" };
  return { ok: true, value: url.toString() };
}

/** The evidence page for the licence: the page where the file and its licence are shown. */
export function validateEvidenceUrl(value: unknown): Result<string> {
  if (typeof value !== "string" || value.length > 500) return { ok: false, error: "source URL is missing or too long" };
  let url: URL;
  try { url = new URL(value); } catch { return { ok: false, error: "source URL is not a valid address" }; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return { ok: false, error: "source URL must be a plain https address" };
  if (!(EVIDENCE_HOSTS as readonly string[]).includes(url.hostname)) return { ok: false, error: `source URL host must be ${EVIDENCE_HOSTS.join(", ")}` };
  return { ok: true, value: url.toString() };
}

/**
 * Licence claims are accepted only for the exact names the registry allows, and the licence URL must be the
 * official one for that name. Share-alike, non-commercial, no-derivatives and "all rights reserved" are refused by
 * never being in ACCEPTED_LICENCES.
 */
export function validateLicence(license: unknown, licenseUrl: unknown): Result<{ license: string; licenseUrl: string }> {
  if (typeof license !== "string") return { ok: false, error: "licence is missing" };
  const official = ACCEPTED_LICENCES[license.trim()];
  if (!official) return { ok: false, error: `licence not accepted: ${license.trim() || "(empty)"}. Accepted: ${Object.keys(ACCEPTED_LICENCES).join(", ")}` };
  if (licenseUrl !== official) return { ok: false, error: `licence URL must be ${official}` };
  return { ok: true, value: { license: license.trim(), licenseUrl: official } };
}

export function validateDate(value: unknown, label: string, today: string): Result<string> {
  if (typeof value !== "string" || !DATE.test(value)) return { ok: false, error: `${label} must be YYYY-MM-DD` };
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return { ok: false, error: `${label} is not a real date` };
  if (value > today) return { ok: false, error: `${label} cannot be in the future` };
  return { ok: true, value };
}

/** Checks the bytes of an uploaded file. Only JPEG, PNG and WebP are accepted, whatever the name says. */
export function sniffImageType(bytes: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export function validateFileSize(bytes: number): Result<number> {
  if (!Number.isInteger(bytes) || bytes <= 0) return { ok: false, error: "file is empty" };
  if (bytes > MAX_UPLOAD_BYTES) return { ok: false, error: `file is larger than ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB` };
  return { ok: true, value: bytes };
}

export function validateImageDimensions(width: number, height: number): Result<{ width: number; height: number }> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return { ok: false, error: "image has no readable size" };
  if (width < MIN_IMAGE_WIDTH) return { ok: false, error: `image must be at least ${MIN_IMAGE_WIDTH} px wide` };
  if (width * height > MAX_INPUT_PIXELS) return { ok: false, error: "image has too many pixels" };
  return { ok: true, value: { width, height } };
}

/** Validates an add request into a proposal change. Every field is checked; nothing is inferred. */
export function validateAddChange(input: Record<string, unknown>, today: string): Result<Extract<ProposalChange, { kind: "add" }>> {
  const productId = validateProductId(input.productId); if (!productId.ok) return productId;
  const imageUrl = validateImageUrl(input.imageUrl); if (!imageUrl.ok) return imageUrl;
  const sourceUrl = validateEvidenceUrl(input.sourceUrl); if (!sourceUrl.ok) return sourceUrl;
  const creator = text(input.creator, 2, 120, "creator"); if (!creator.ok) return creator;
  const licence = validateLicence(input.license, input.licenseUrl); if (!licence.ok) return licence;
  const attribution = text(input.attribution, 10, 300, "attribution"); if (!attribution.ok) return attribution;
  const alt = text(input.alt, 5, 160, "alt text"); if (!alt.ok) return alt;
  const verifiedOn = validateDate(input.verifiedOn, "licence check date", today); if (!verifiedOn.ok) return verifiedOn;
  const evidenceNote = text(input.evidenceNote, 5, 300, "evidence note"); if (!evidenceNote.ok) return evidenceNote;
  return {
    ok: true,
    value: {
      kind: "add", productId: productId.value, imageUrl: imageUrl.value, sourceUrl: sourceUrl.value,
      creator: creator.value, license: licence.value.license, licenseUrl: licence.value.licenseUrl,
      attribution: attribution.value, alt: alt.value, verifiedOn: verifiedOn.value, evidenceNote: evidenceNote.value,
    },
  };
}

export function validateRemoveChange(input: Record<string, unknown>): Result<Extract<ProposalChange, { kind: "remove" }>> {
  const productId = validateProductId(input.productId); if (!productId.ok) return productId;
  if (typeof input.file !== "string" || !FILE.test(input.file)) return { ok: false, error: "file name is not valid" };
  const reason = text(input.reason, 5, 200, "reason"); if (!reason.ok) return reason;
  return { ok: true, value: { kind: "remove", productId: productId.value, file: input.file, reason: reason.value } };
}

export function validateReorderChange(input: Record<string, unknown>, existingFiles: string[]): Result<Extract<ProposalChange, { kind: "reorder" }>> {
  const productId = validateProductId(input.productId); if (!productId.ok) return productId;
  if (!Array.isArray(input.files) || input.files.some((f) => typeof f !== "string" || !FILE.test(f))) {
    return { ok: false, error: "order must be a list of image file names" };
  }
  const files = input.files as string[];
  const sameSet = files.length === existingFiles.length && new Set(files).size === files.length && existingFiles.every((f) => files.includes(f));
  if (!sameSet) return { ok: false, error: "order must list every current image for the product exactly once" };
  return { ok: true, value: { kind: "reorder", productId: productId.value, files } };
}

/**
 * Applies a change to the registry in memory. The first record for a product is its primary image, so reorder and
 * primary selection rewrite that product's slots in order. Returns the new list, or an error naming the problem.
 */
export function applyChange(
  records: RepoImageRecord[],
  change: ProposalChange,
  knownProductIds: Set<string>,
  fileExists: (file: string) => boolean
): Result<RepoImageRecord[]> {
  if (change.kind === "add") {
    const file = nextFileName(records, change.productId);
    const record: RepoImageRecord = {
      productId: change.productId, file, alt: change.alt, sourceUrl: change.sourceUrl, creator: change.creator,
      license: change.license, licenseUrl: change.licenseUrl, attribution: change.attribution,
      retrievedOn: change.verifiedOn, verifiedOn: change.verifiedOn,
    };
    const next = [...records, record];
    // The new file is written only after the change is accepted, so it is allowed to be missing here.
    const problems = validateRepoImageRecords(next, knownProductIds, (f) => f === file || fileExists(f));
    if (problems.length) return { ok: false, error: problems.map((p) => p.message).join("; ") };
    return { ok: true, value: next };
  }
  if (change.kind === "remove") {
    if (!records.some((r) => r.file === change.file && r.productId === change.productId)) {
      return { ok: false, error: `no image ${change.file} for ${change.productId}` };
    }
    return { ok: true, value: records.filter((r) => !(r.file === change.file && r.productId === change.productId)) };
  }
  const existing = records.filter((r) => r.productId === change.productId);
  const existingFiles = existing.map((r) => r.file);
  if (!existingFiles.length || !change.files.every((f) => existingFiles.includes(f)) || change.files.length !== existingFiles.length) {
    return { ok: false, error: "order does not match the current images" };
  }
  const byFile = new Map(existing.map((r) => [r.file, r]));
  const ordered = change.files.map((f) => byFile.get(f)!);
  let k = 0;
  const next = records.map((r) => (r.productId === change.productId ? ordered[k++] : r));
  return { ok: true, value: next };
}

/** The next free file name for a product: <product>-<n>.webp, never reusing a name in the registry. */
export function nextFileName(records: RepoImageRecord[], productId: string): string {
  const used = new Set(records.map((r) => r.file));
  for (let n = 1; ; n++) {
    const candidate = `${productId}-${n}.webp`;
    if (!used.has(candidate)) return candidate;
  }
}

export type ReviewStatus = "pending" | "rejected";
export interface ReviewLogEntry {
  proposalId: string;
  productId: string;
  status: ReviewStatus;
  summary: string;
  recordedOn: string;
}

/** The statuses shown for each image. "approved" means the image is in the merged registry. */
export function imageStatus(file: string, registry: RepoImageRecord[]): "approved" | "not in registry" {
  return registry.some((r) => r.file === file) ? "approved" : "not in registry";
}
