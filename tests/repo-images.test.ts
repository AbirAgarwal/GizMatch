import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import bundled from "../src/generated/catalog.snapshot.json";
import {
  ACCEPTED_LICENCES,
  type RepoImageRecord,
  repoImageRecords,
  resolveProductImages,
  toProductImage,
  validateRepoImageRecords,
  withRepositoryImages,
} from "../src/lib/repo-images";
import type { Product, ProductImage } from "../src/types";

const imagesDir = path.join(__dirname, "..", "public", "catalogue-images");
const fileExists = (file: string) => fs.existsSync(path.join(imagesDir, file));
const productIds = new Set((bundled as unknown as { products: Product[] }).products.map((p) => p.id));

const good: RepoImageRecord = {
  productId: "apple-iphone-16",
  file: "apple-iphone-16-test.webp",
  alt: "Apple iPhone 16",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
  creator: "Example Author",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  attribution: "Example by Example Author, CC BY 4.0, via Wikimedia Commons",
  retrievedOn: "2026-12-28",
  verifiedOn: "2026-12-28",
};

const never = () => false;

function dbImage(reviewStatus: ProductImage["reviewStatus"]): ProductImage {
  return {
    src: "https://example.test/db.webp",
    storageBucket: "product-images",
    storagePath: "db.webp",
    alt: "database",
    sourceUrl: null,
    credit: null,
    license: null,
    licenseUrl: null,
    reviewStatus,
  };
}

describe("repository image records", () => {
  it("accepts a well-formed record whose file exists", () => {
    expect(validateRepoImageRecords([good], productIds, () => true)).toEqual([]);
  });

  it("refuses an unknown product", () => {
    const problems = validateRepoImageRecords([{ ...good, productId: "no-such-product" }], productIds, () => true);
    expect(problems.map((p) => p.message).join(" ")).toMatch(/unknown product/);
  });

  it("refuses a licence outside the accepted list, including non-commercial variants", () => {
    const problems = validateRepoImageRecords(
      [{ ...good, license: "CC BY-NC 4.0", licenseUrl: "https://creativecommons.org/licenses/by-nc/4.0/" }],
      productIds,
      () => true
    );
    expect(problems.map((p) => p.message).join(" ")).toMatch(/licence not accepted/);
  });

  it("refuses a licence URL that does not match the licence name", () => {
    const problems = validateRepoImageRecords([{ ...good, licenseUrl: "https://example.test/licence" }], productIds, () => true);
    expect(problems.map((p) => p.message).join(" ")).toMatch(/licence URL does not match/);
  });

  it("refuses a record with no creator, no attribution or a non-https source", () => {
    const problems = validateRepoImageRecords(
      [{ ...good, creator: "", attribution: "", sourceUrl: "http://example.test/file" }],
      productIds,
      () => true
    );
    const text = problems.map((p) => p.message).join(" ");
    expect(text).toMatch(/creator missing/);
    expect(text).toMatch(/attribution missing/);
    expect(text).toMatch(/source URL must be https/);
  });

  it("refuses a file that is missing or not a lowercase WebP name", () => {
    const problems = validateRepoImageRecords(
      [{ ...good, file: "Bad Name.jpg" }],
      productIds,
      () => false
    );
    const text = problems.map((p) => p.message).join(" ");
    expect(text).toMatch(/kebab-case/);
    expect(text).toMatch(/file missing/);
  });

  it("refuses two records that use the same file", () => {
    const problems = validateRepoImageRecords([good, { ...good, productId: "google-pixel-9" }], productIds, () => true);
    expect(problems.map((p) => p.message).join(" ")).toMatch(/file used twice/);
  });

  it("accepts only the licences in the allowlist", () => {
    expect(Object.keys(ACCEPTED_LICENCES)).toEqual(expect.arrayContaining(["CC BY 4.0", "CC0", "Public domain"]));
    expect(Object.keys(ACCEPTED_LICENCES).some((name) => name.includes("NC") || name.includes("ND"))).toBe(false);
  });

  it("refuses share-alike licences, because resized WebP copies would carry share-alike obligations", () => {
    expect(Object.keys(ACCEPTED_LICENCES).some((name) => name.includes("SA"))).toBe(false);
    const problems = validateRepoImageRecords(
      [{ ...good, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" }],
      productIds,
      () => true
    );
    expect(problems.map((p) => p.message).join(" ")).toMatch(/licence not accepted: CC BY-SA 4.0/);
  });

  it("validates the committed registry against the real files and catalogue", () => {
    const problems = validateRepoImageRecords(repoImageRecords(), productIds, fileExists);
    expect(problems).toEqual([]);
  });

  it("each committed image file is a real WebP", () => {
    for (const record of repoImageRecords()) {
      const bytes = fs.readFileSync(path.join(imagesDir, record.file));
      expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
      expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
    }
  });
});

describe("image precedence", () => {
  it("uses an approved database image in preference to a repository image", () => {
    const images = resolveProductImages([dbImage("approved")], [good], good.productId);
    expect(images).toHaveLength(1);
    expect(images[0].src).toBe("https://example.test/db.webp");
  });

  it("uses the repository image when the database has only unapproved images", () => {
    const images = resolveProductImages([dbImage("pending"), dbImage("rejected")], [good], good.productId);
    expect(images.map((i) => i.src)).toEqual([`/catalogue-images/${good.file}`]);
    expect(images.every((i) => i.reviewStatus === "approved")).toBe(true);
  });

  it("never returns an unapproved database image, even when no repository image exists", () => {
    expect(resolveProductImages([dbImage("pending")], [], good.productId)).toEqual([]);
  });

  it("returns no images when neither source has one, so the text fallback shows", () => {
    expect(resolveProductImages([], [], good.productId)).toEqual([]);
  });

  it("maps a repository record to a same-origin path with its provenance", () => {
    const image = toProductImage(good);
    expect(image.src).toBe(`/catalogue-images/${good.file}`);
    expect(image.credit).toBe(good.creator);
    expect(image.licenseUrl).toBe(good.licenseUrl);
  });

  it("applies the rule per product and does not change products without records", () => {
    const products = (bundled as unknown as { products: Product[] }).products;
    const withRecord = withRepositoryImages(products, [good]);
    const target = withRecord.find((p) => p.id === good.productId);
    expect(target?.images[0]?.src).toBe(`/catalogue-images/${good.file}`);
    const others = withRecord.filter((p) => p.id !== good.productId);
    expect(others.every((p) => p.images.length === 0)).toBe(true);
  });
});
