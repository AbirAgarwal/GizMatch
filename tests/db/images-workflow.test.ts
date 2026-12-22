import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { approveImage, rejectImage, stageImage, PUBLIC_BUCKET, PENDING_BUCKET, type StorageApi } from "../../scripts/catalog/images";
import type { SqlClient } from "../../scripts/catalog/db";
import { asRole, expectDenied, loadedDatabase } from "./harness";

/** In-memory storage with the same upload, download and remove semantics as the real API. */
class MemoryStorage implements StorageApi {
  objects = new Map<string, Uint8Array>();
  uploads = 0;
  private key(bucket: string, path: string) {
    return `${bucket}/${path}`;
  }
  async upload(bucket: string, path: string, bytes: Uint8Array) {
    this.uploads++;
    if (this.objects.has(this.key(bucket, path))) throw new Error("already exists");
    this.objects.set(this.key(bucket, path), bytes);
  }
  async download(bucket: string, path: string) {
    const b = this.objects.get(this.key(bucket, path));
    if (!b) throw new Error("not found");
    return b;
  }
  async remove(bucket: string, path: string) {
    this.objects.delete(this.key(bucket, path));
  }
  has(bucket: string, path: string) {
    return this.objects.has(this.key(bucket, path));
  }
}

const BYTES = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
const LICENCE = {
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
  credit: "Example Photographer",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  licenceType: "cc_by_sa",
  retrievedOn: "2026-12-01",
  commercialUseAllowed: true,
  derivativesAllowed: true,
  shareAlikeRequired: true,
};
const APPROVAL = { approvedBy: "reviewer@example.test", intendedUse: "display_unchanged" as const };

let db: SqlClient;
let storage: MemoryStorage;

beforeEach(async () => {
  ({ db } = await loadedDatabase());
  storage = new MemoryStorage();
});

afterEach(async () => {
  await db?.close();
});

const stage = (extra: Partial<Parameters<typeof stageImage>[2]> = {}) =>
  stageImage(db, storage, { legacyId: "samsung-galaxy-s25", position: 10, alt: "Galaxy S25", bytes: BYTES, contentType: "image/webp", ...LICENCE, ...extra });

async function status(id: string) {
  const { rows } = await db.query<{ review_status: string; storage_bucket: string }>(
    "select review_status, storage_bucket from public.product_images where id = $1", [id]
  );
  return rows[0];
}

describe("staging", () => {
  it("keeps a new image private until it is approved", async () => {
    const id = await stage();
    expect([...storage.objects.keys()].filter((k) => k.startsWith(`${PENDING_BUCKET}/`))).toHaveLength(1);
    expect([...storage.objects.keys()].some((k) => k.startsWith(`${PUBLIC_BUCKET}/`))).toBe(false);
    expect(await status(id)).toEqual({ review_status: "pending", storage_bucket: PENDING_BUCKET });
  });

  it("refuses files that are too large, of the wrong type, or without alt text", async () => {
    await expect(stage({ bytes: new Uint8Array(2 * 1024 * 1024 + 1) })).rejects.toThrow(/larger than 2 MiB/);
    await expect(stage({ contentType: "image/gif" as "image/webp" })).rejects.toThrow(/not allowed/);
    await expect(stage({ alt: "  " })).rejects.toThrow(/alt text/);
    expect(storage.objects.size).toBe(0);
  });

  it("refuses an insecure source link", async () => {
    await expect(stage({ sourceUrl: "http://example.com/x.jpg" })).rejects.toThrow(/https/);
  });

  it("removes the uploaded file if the database write fails", async () => {
    await expect(stage({ legacyId: "no-such-product" })).rejects.toThrow(/No product/);
    expect(storage.objects.size).toBe(0);
  });
});

describe("approval", () => {
  it("refuses to approve without a licence type, and moves nothing", async () => {
    const id = await stage({ licenceType: undefined });
    await expect(approveImage(db, storage, id, APPROVAL)).rejects.toThrow(/Cannot approve: licence type is unknown/);
    expect(await status(id)).toEqual({ review_status: "pending", storage_bucket: PENDING_BUCKET });
    expect([...storage.objects.keys()].some((k) => k.startsWith(`${PUBLIC_BUCKET}/`))).toBe(false);
  });

  it("moves an approved image to the public bucket and removes the private copy", async () => {
    const id = await stage();
    await approveImage(db, storage, id, APPROVAL);
    expect(await status(id)).toEqual({ review_status: "approved", storage_bucket: PUBLIC_BUCKET });
    const publicKeys = [...storage.objects.keys()].filter((k) => k.startsWith(`${PUBLIC_BUCKET}/`));
    const pendingKeys = [...storage.objects.keys()].filter((k) => k.startsWith(`${PENDING_BUCKET}/`));
    expect(publicKeys).toHaveLength(1);
    expect(pendingKeys).toHaveLength(0);
  });

  it("shows an approved image to anonymous users through the catalogue", async () => {
    const id = await stage();
    await approveImage(db, storage, id, APPROVAL);
    const rows = await asRole<{ n: number }>(db, "anon",
      "select count(*)::int as n from public.product_images where id = $1 and review_status = 'approved'", [id]);
    expect(rows[0].n).toBe(1);
  });

  it("does not approve an image twice", async () => {
    const id = await stage();
    await approveImage(db, storage, id, APPROVAL);
    await expect(approveImage(db, storage, id, APPROVAL)).rejects.toThrow(/Only pending images/);
  });
});

describe("rejection", () => {
  it("removes an approved image from the public bucket and hides it", async () => {
    const id = await stage();
    await approveImage(db, storage, id, APPROVAL);
    await rejectImage(db, storage, id);
    expect(await status(id)).toEqual({ review_status: "rejected", storage_bucket: PENDING_BUCKET });
    expect([...storage.objects.keys()].some((k) => k.startsWith(`${PUBLIC_BUCKET}/`))).toBe(false);
    const visible = await asRole<{ n: number }>(db, "anon", "select count(*)::int as n from public.product_images where id = $1", [id]);
    expect(visible[0].n).toBe(0);
  });

  it("rejects a pending image without any public copy to remove", async () => {
    const id = await stage();
    await rejectImage(db, storage, id);
    expect(await status(id)).toEqual({ review_status: "rejected", storage_bucket: PENDING_BUCKET });
  });

  it("never lets a rejected image become public again through approval", async () => {
    const id = await stage();
    await rejectImage(db, storage, id);
    await expect(approveImage(db, storage, id, APPROVAL)).rejects.toThrow(/Only pending images/);
  });
});

describe("anonymous users cannot change images", () => {
  it("cannot change review status or bucket", async () => {
    const id = await stage();
    const message = await expectDenied(db, "anon", `update public.product_images set review_status = 'approved' where id = '${id}'`);
    expect(message).toMatch(/permission denied|row-level security/);
  });
});
