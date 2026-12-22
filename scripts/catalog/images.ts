/**
 * Image review workflow. Keeps each product_images row and its storage object in step.
 *
 *   stageImage    upload to the PRIVATE bucket as pending. Not visible to anyone.
 *   approveImage  copy to the PUBLIC bucket, mark approved, then remove the private copy.
 *   rejectImage   mark rejected, move any public copy back to the private bucket, and
 *                 remove it from the public bucket. Rejected images are never public.
 *
 * Every step that changes storage is undone if the matching database update fails, so a
 * row and its file cannot drift apart silently. Approval needs a complete licence record.
 */
import { createHash } from "node:crypto";
import type { SqlClient } from "./db";
import { evaluateLicence, type IntendedUse, type LicenceInput } from "./licence";

export const PUBLIC_BUCKET = "product-images";
export const PENDING_BUCKET = "product-images-pending";
export const MAX_BYTES = 2 * 1024 * 1024;
export const ALLOWED_TYPES = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" } as const;

export interface StorageApi {
  upload(bucket: string, path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  download(bucket: string, path: string): Promise<Uint8Array>;
  remove(bucket: string, path: string): Promise<void>;
}

export interface StageInput {
  legacyId: string;
  position: number;
  alt: string;
  bytes: Uint8Array;
  contentType: keyof typeof ALLOWED_TYPES;
  sourceUrl?: string;
  credit?: string;
  license?: string;
  licenseUrl?: string;
  /** Machine-readable licence (see licence.ts). Needed before approval. */
  licenceType?: string;
  retrievedOn?: string;
  commercialUseAllowed?: boolean;
  derivativesAllowed?: boolean;
  shareAlikeRequired?: boolean;
  /** For manufacturer_permission: the sources row that records the written permission. */
  permissionSourceId?: string;
}

export interface Approval {
  approvedBy: string;
  intendedUse: IntendedUse;
}

export interface ImageRow {
  id: string;
  review_status: string;
  storage_bucket: string | null;
  storage_path: string | null;
  source_url: string | null;
  credit: string | null;
  license: string | null;
  license_url: string | null;
  licence_type: string | null;
  attribution_text: string | null;
  retrieved_on: string | null;
  commercial_use_allowed: boolean | null;
  derivatives_allowed: boolean | null;
  share_alike_required: boolean | null;
  permission_source_id: string | null;
}

export function validateInput(input: StageInput): void {
  if (!ALLOWED_TYPES[input.contentType]) throw new Error(`Image type ${input.contentType} is not allowed`);
  if (input.bytes.length === 0) throw new Error("Image is empty");
  if (input.bytes.length > MAX_BYTES) throw new Error("Image is larger than 2 MiB");
  if (!/^[a-z0-9-]+$/.test(input.legacyId)) throw new Error("legacyId is not a valid product id");
  if (!Number.isInteger(input.position) || input.position < 0) throw new Error("position must be a non-negative integer");
  if (!input.alt.trim()) throw new Error("alt text is required");
  if (input.sourceUrl !== undefined && !input.sourceUrl.startsWith("https://")) throw new Error("sourceUrl must be https");
  if (input.licenseUrl !== undefined && !input.licenseUrl.startsWith("https://")) throw new Error("licenseUrl must be https");
}

function objectPath(input: StageInput): string {
  const digest = createHash("sha256").update(input.bytes).digest("hex").slice(0, 16);
  return `${input.legacyId}/${input.position}-${digest}.${ALLOWED_TYPES[input.contentType]}`;
}

function contentTypeOf(path: string): string {
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function stageImage(db: SqlClient, storage: StorageApi, input: StageInput): Promise<string> {
  validateInput(input);
  const path = objectPath(input);
  await storage.upload(PENDING_BUCKET, path, input.bytes, input.contentType);
  try {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.product_images (product_id, position, storage_bucket, storage_path, alt,
         source_url, credit, license, license_url, review_status, licence_type, attribution_text,
         retrieved_on, commercial_use_allowed, derivatives_allowed, share_alike_required, permission_source_id)
       select id, $2, $3, $4, $5, $6, $7, $8, $9, 'pending', $10, $7, $11, $12, $13, $14, $15
       from public.products where legacy_id = $1
       returning id`,
      [input.legacyId, input.position, PENDING_BUCKET, path, input.alt, input.sourceUrl ?? null,
        input.credit ?? null, input.license ?? null, input.licenseUrl ?? null,
        input.licenceType ?? null, input.retrievedOn ?? null, input.commercialUseAllowed ?? null,
        input.derivativesAllowed ?? null, input.shareAlikeRequired ?? null, input.permissionSourceId ?? null]
    );
    if (rows.length !== 1) throw new Error(`No product with id ${input.legacyId}`);
    return rows[0].id;
  } catch (error) {
    await storage.remove(PENDING_BUCKET, path);
    throw error;
  }
}

async function getImage(db: SqlClient, imageId: string): Promise<ImageRow> {
  const { rows } = await db.query<ImageRow>(
    `select id, review_status, storage_bucket, storage_path, source_url, credit, license, license_url,
       licence_type, attribution_text, retrieved_on::text as retrieved_on, commercial_use_allowed,
       derivatives_allowed, share_alike_required, permission_source_id
     from public.product_images where id = $1`,
    [imageId]
  );
  if (rows.length !== 1) throw new Error(`No product image ${imageId}`);
  return rows[0];
}

/** The licence fields as the licence module reads them. */
export function licenceOf(image: ImageRow): LicenceInput {
  return {
    licenceType: image.licence_type,
    sourceUrl: image.source_url,
    licenceUrl: image.license_url,
    attribution: image.attribution_text ?? image.credit,
    retrievedOn: image.retrieved_on,
    commercialUseAllowed: image.commercial_use_allowed,
    derivativesAllowed: image.derivatives_allowed,
    shareAlikeRequired: image.share_alike_required,
    permissionSourceId: image.permission_source_id,
  };
}

export async function approveImage(db: SqlClient, storage: StorageApi, imageId: string, approval: Approval): Promise<void> {
  const image = await getImage(db, imageId);
  if (image.review_status !== "pending") throw new Error(`Only pending images can be approved (status is ${image.review_status})`);
  if (!image.storage_path) throw new Error("Image has no stored file");
  if (!approval.approvedBy.trim()) throw new Error("Cannot approve: approver is required");
  const decision = evaluateLicence(licenceOf(image), approval.intendedUse);
  if (!decision.allowed) throw new Error(`Cannot approve: ${decision.reasons.join("; ")}`);

  const bytes = await storage.download(PENDING_BUCKET, image.storage_path);
  await storage.upload(PUBLIC_BUCKET, image.storage_path, bytes, contentTypeOf(image.storage_path));
  try {
    await db.query("begin");
    const { rows } = await db.query(
      `update public.product_images
       set review_status = 'approved', storage_bucket = $2, intended_use = $3, approved_by = $4
       where id = $1 and review_status = 'pending' returning id`,
      [imageId, PUBLIC_BUCKET, approval.intendedUse, approval.approvedBy.trim()]
    );
    if (rows.length !== 1) throw new Error("Image changed while it was being approved");
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    await storage.remove(PUBLIC_BUCKET, image.storage_path);
    throw error;
  }
  await storage.remove(PENDING_BUCKET, image.storage_path);
}

export async function rejectImage(db: SqlClient, storage: StorageApi, imageId: string): Promise<void> {
  const image = await getImage(db, imageId);
  if (image.review_status === "rejected") return;
  if (image.review_status === "legacy_unverified") throw new Error("Legacy images are managed by the import, not by review");
  if (!image.storage_path) throw new Error("Image has no stored file");

  const wasPublic = image.storage_bucket === PUBLIC_BUCKET;
  if (wasPublic) {
    // Put the file back in the private bucket before the public copy is removed.
    const bytes = await storage.download(PUBLIC_BUCKET, image.storage_path);
    await storage.upload(PENDING_BUCKET, image.storage_path, bytes, contentTypeOf(image.storage_path));
  }
  try {
    await db.query("begin");
    const { rows } = await db.query(
      `update public.product_images set review_status = 'rejected', storage_bucket = $2
       where id = $1 and review_status in ('pending', 'approved') returning id`,
      [imageId, PENDING_BUCKET]
    );
    if (rows.length !== 1) throw new Error("Image changed while it was being rejected");
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    if (wasPublic) await storage.remove(PENDING_BUCKET, image.storage_path);
    throw error;
  }
  // The private copy is kept as a record of the decision. Only the public copy must go.
  if (wasPublic) await storage.remove(PUBLIC_BUCKET, image.storage_path);
}

/** Supabase Storage through the official client (service role). */
export function supabaseStorage(client: {
  storage: {
    from(bucket: string): {
      upload(path: string, body: Uint8Array, options: { contentType: string; upsert: boolean }): Promise<{ error: { message: string } | null }>;
      download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }>;
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
    };
  };
}): StorageApi {
  const check = (error: { message: string } | null, what: string) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };
  return {
    upload: async (bucket, path, bytes, contentType) => {
      const { error } = await client.storage.from(bucket).upload(path, bytes, { contentType, upsert: false });
      check(error, `upload ${bucket}/${path}`);
    },
    download: async (bucket, path) => {
      const { data, error } = await client.storage.from(bucket).download(path);
      check(error, `download ${bucket}/${path}`);
      return new Uint8Array(await data!.arrayBuffer());
    },
    remove: async (bucket, path) => {
      const { error } = await client.storage.from(bucket).remove([path]);
      check(error, `remove ${bucket}/${path}`);
    },
  };
}
