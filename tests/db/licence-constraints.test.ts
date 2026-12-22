import { afterEach, describe, expect, it } from "vitest";
import type { SqlClient } from "../../scripts/catalog/db";
import { approveImage, stageImage, type StageInput, type StorageApi } from "../../scripts/catalog/images";
import { loadedDatabase } from "./harness";

/**
 * Image licence rules at the database and at the approval path. The storage is an in-memory fake;
 * the rows and constraints are real (in-memory Postgres). Everything here is PGlite, not production.
 */

const opened: SqlClient[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) await db.close();
});

async function fresh(): Promise<{ db: SqlClient; storage: StorageApi }> {
  const { db } = await loadedDatabase();
  opened.push(db);
  const files = new Map<string, Uint8Array>();
  const storage: StorageApi = {
    upload: async (bucket, path, bytes) => {
      files.set(`${bucket}/${path}`, bytes);
    },
    download: async (bucket, path) => {
      const bytes = files.get(`${bucket}/${path}`);
      if (!bytes) throw new Error(`no object ${bucket}/${path}`);
      return bytes;
    },
    remove: async (bucket, path) => {
      files.delete(`${bucket}/${path}`);
    },
  };
  return { db, storage };
}

const BYTES = new Uint8Array([1, 2, 3, 4]);
const CC_BY: StageInput = {
  legacyId: "apple-iphone-16",
  position: 60,
  alt: "Test image",
  bytes: BYTES,
  contentType: "image/webp",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Test.webp",
  credit: "Test photographer",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  licenceType: "cc_by",
  retrievedOn: "2026-12-01",
  commercialUseAllowed: true,
  derivativesAllowed: false,
  shareAlikeRequired: false,
};

async function stageFails(db: SqlClient, storage: StorageApi, input: Partial<StageInput>): Promise<string> {
  try {
    await stageImage(db, storage, { ...CC_BY, ...input });
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected the database to refuse the image, but it was stored");
}

describe("the database refuses licence URLs that are not the official ones", () => {
  it("refuses a non-commercial CC BY-NC link, even when labelled cc_by", async () => {
    const { db, storage } = await fresh();
    expect(await stageFails(db, storage, { licenseUrl: "https://creativecommons.org/licenses/by-nc/4.0/" })).toMatch(
      /product_images_licence_url_official/
    );
  });

  it("refuses a no-derivatives CC BY-ND link", async () => {
    const { db, storage } = await fresh();
    expect(await stageFails(db, storage, { licenseUrl: "https://creativecommons.org/licenses/by-nd/4.0/" })).toMatch(
      /product_images_licence_url_official/
    );
  });

  it("refuses an arbitrary https link as proof of a cc_by licence", async () => {
    const { db, storage } = await fresh();
    expect(await stageFails(db, storage, { licenseUrl: "https://example.com/i-say-its-cc" })).toMatch(
      /product_images_licence_url_official/
    );
  });

  it("refuses a CC BY-SA link for a cc_by licence type", async () => {
    const { db, storage } = await fresh();
    expect(
      await stageFails(db, storage, { licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" })
    ).toMatch(/product_images_licence_url_official/);
  });

  it("refuses a cc_by licence type that records share-alike as required", async () => {
    const { db, storage } = await fresh();
    expect(await stageFails(db, storage, { shareAlikeRequired: true })).toMatch(/product_images_share_alike_consistent/);
  });

  it("refuses a cc_by_sa licence type that does not record share-alike", async () => {
    const { db, storage } = await fresh();
    expect(
      await stageFails(db, storage, {
        licenceType: "cc_by_sa",
        licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
        shareAlikeRequired: false,
      })
    ).toMatch(/product_images_share_alike_consistent/);
  });

  it("accepts the official CC BY link (control case)", async () => {
    const { db, storage } = await fresh();
    await expect(stageImage(db, storage, CC_BY)).resolves.toEqual(expect.any(String));
  });
});

describe("manufacturer permission is tied to a recorded source, checked by the database", () => {
  /** Inserts a real sources row and returns its id and link. The link is what a permission image must carry. */
  async function permissionSource(db: SqlClient): Promise<{ id: string; url: string }> {
    const url = "https://www.example-maker.test/press/permission-letter.pdf";
    await db.query("insert into public.sources (url, title) values ($1, 'Test permission letter') on conflict (url) do nothing", [url]);
    const { rows } = await db.query<{ id: string; url: string }>("select id, url from public.sources where url = $1", [url]);
    return rows[0];
  }

  const permissionInput = (source: { id: string; url: string } | null, overrides: Partial<StageInput> = {}): StageInput => ({
    ...CC_BY,
    licenceType: "manufacturer_permission",
    licenseUrl: source?.url,
    license: "Written permission",
    credit: "Manufacturer press office",
    shareAlikeRequired: false,
    permissionSourceId: source?.id,
    ...overrides,
  });

  it("refuses a permission source reference that is not a valid id", async () => {
    const { db, storage } = await fresh();
    const source = await permissionSource(db);
    expect(await stageFails(db, storage, permissionInput(source, { permissionSourceId: "not-a-uuid" }))).toMatch(
      /invalid input syntax for type uuid/
    );
  });

  it("refuses a permission image with no recorded source", async () => {
    const { db, storage } = await fresh();
    expect(await stageFails(db, storage, permissionInput(null))).toMatch(/manufacturer permission needs a permission source/);
  });

  it("refuses a permission image whose link is not the recorded source's link", async () => {
    const { db, storage } = await fresh();
    const source = await permissionSource(db);
    expect(
      await stageFails(db, storage, permissionInput(source, { licenseUrl: "https://example.com/some-other-page" }))
    ).toMatch(/must be the link of the recorded permission source/);
  });

  it("refuses a permission image that names a source row that does not exist", async () => {
    const { db, storage } = await fresh();
    const source = await permissionSource(db);
    expect(
      await stageFails(db, storage, permissionInput({ id: "7d3c1a4e-2b9f-4e8a-9c61-0f5d2a7b8e10", url: source.url }))
    ).toMatch(/must be the link of the recorded permission source|foreign key/);
  });

  it("the approval path accepts the image once it names its recorded source and that source's link", async () => {
    const { db, storage } = await fresh();
    const source = await permissionSource(db);
    const id = await stageImage(db, storage, permissionInput(source));
    await approveImage(db, storage, id, { approvedBy: "reviewer@example.test", intendedUse: "display_unchanged" });
    const approved = await db.query<{ review_status: string; permission_source_id: string }>(
      "select review_status, permission_source_id from public.product_images where id = $1",
      [id]
    );
    expect(approved.rows[0]).toEqual({ review_status: "approved", permission_source_id: source.id });
  });

  it("the database refuses to mark a permission image approved once its source is removed from it, even by a direct update", async () => {
    const { db, storage } = await fresh();
    const source = await permissionSource(db);
    const id = await stageImage(db, storage, permissionInput(source));
    await expect(
      db.query(
        `update public.product_images set review_status = 'approved', storage_bucket = 'product-images',
           intended_use = 'display_unchanged', approved_by = 'reviewer@example.test', permission_source_id = null
         where id = $1`,
        [id]
      )
    ).rejects.toThrow(/manufacturer permission needs a permission source/);
  });
});
