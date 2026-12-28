/**
 * Repository product images.
 *
 * Images are stored as WebP files in public/catalogue-images/ and described in
 * src/data/product-images.json. Each record carries the provenance needed to reuse the image:
 * where it came from, who made it, the licence, the attribution text and when the licence was checked.
 *
 * Precedence for a product's images:
 *   1. Approved database images (Supabase image workflow), when there are any.
 *   2. Otherwise the repository images for that product.
 *   3. Otherwise none, and the page shows the text fallback.
 *
 * Database images that are not approved never reach this module: the public loader removes them first
 * (see lib/public-catalogue.ts). Repository images are only ever served from our own origin.
 */
import type { Product, ProductImage } from "../types";
import records from "../data/product-images.json";

export interface RepoImageRecord {
  /** Product id the image illustrates (the catalogue id, e.g. "apple-iphone-16"). */
  productId: string;
  /** File name inside public/catalogue-images/. Must end in .webp. */
  file: string;
  alt: string;
  /** Page the original was obtained from (https). */
  sourceUrl: string;
  /** Author or rights holder as credited on the source page. */
  creator: string;
  /** Licence name exactly as recorded by the source, e.g. "CC BY-SA 4.0". */
  license: string;
  licenseUrl: string;
  /** Attribution text to show with the image. */
  attribution: string;
  /** Date the file was downloaded (YYYY-MM-DD). */
  retrievedOn: string;
  /** Date the licence was checked on the source page (YYYY-MM-DD). */
  verifiedOn: string;
}

/**
 * The licences the repository accepts. Anything else is refused, including "All rights reserved",
 * non-commercial and no-derivatives variants, because a shopping site needs commercial reuse and
 * resized copies.
 *
 * Share-alike licences (CC BY-SA) are refused on purpose. The site resizes and re-encodes every image to WebP,
 * which is an adaptation, so share-alike would require each published copy to carry the same licence and
 * attribution. The site cannot yet guarantee that for each image (see docs/PROGRESS.md, image licence review).
 */
export const ACCEPTED_LICENCES: Record<string, string> = {
  "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
  "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
  "Public domain": "https://creativecommons.org/publicdomain/mark/1.0/",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILE = /^[a-z0-9][a-z0-9-]*\.webp$/;

export interface RepoImageProblem {
  index: number;
  message: string;
}

/**
 * Checks every record against the rules. Pure: the caller supplies the known product ids and a file check,
 * so the same rules run in tests and in the build check.
 */
export function validateRepoImageRecords(
  list: RepoImageRecord[],
  knownProductIds: Set<string>,
  fileExists: (file: string) => boolean
): RepoImageProblem[] {
  const problems: RepoImageProblem[] = [];
  const seenFiles = new Set<string>();
  list.forEach((r, index) => {
    const fail = (message: string) => problems.push({ index, message });
    if (!knownProductIds.has(r.productId)) fail(`unknown product ${r.productId}`);
    if (!FILE.test(r.file)) fail(`file name must be lowercase kebab-case ending in .webp: ${r.file}`);
    if (seenFiles.has(r.file)) fail(`file used twice: ${r.file}`);
    seenFiles.add(r.file);
    if (!fileExists(r.file)) fail(`file missing: ${r.file}`);
    if (!r.alt?.trim()) fail("alt text missing");
    if (!/^https:\/\//.test(r.sourceUrl ?? "")) fail("source URL must be https");
    if (!r.creator?.trim()) fail("creator missing");
    if (!r.attribution?.trim()) fail("attribution missing");
    const licenceUrl = ACCEPTED_LICENCES[r.license];
    if (!licenceUrl) fail(`licence not accepted: ${r.license}`);
    else if (r.licenseUrl !== licenceUrl) fail(`licence URL does not match ${r.license}`);
    if (!DATE.test(r.retrievedOn ?? "")) fail("retrievedOn must be YYYY-MM-DD");
    if (!DATE.test(r.verifiedOn ?? "")) fail("verifiedOn must be YYYY-MM-DD");
    if (r.verifiedOn && r.retrievedOn && r.verifiedOn < r.retrievedOn) fail("verified before retrieved");
  });
  return problems;
}

/** The repository records as a typed list. Nothing here is served until validation passes. */
export function repoImageRecords(): RepoImageRecord[] {
  return records as RepoImageRecord[];
}

export function toProductImage(record: RepoImageRecord): ProductImage {
  return {
    src: `/catalogue-images/${record.file}`,
    storageBucket: null,
    storagePath: null,
    alt: record.alt,
    sourceUrl: record.sourceUrl,
    credit: record.creator,
    license: record.license,
    licenseUrl: record.licenseUrl,
    reviewStatus: "approved",
  };
}

/**
 * Applies the precedence rule. Approved database images win. Repository images are used only when a product
 * has no approved database image.
 */
export function resolveProductImages(
  databaseImages: ProductImage[],
  repository: RepoImageRecord[],
  productId: string
): ProductImage[] {
  const approved = databaseImages.filter((image) => image.reviewStatus === "approved");
  if (approved.length > 0) return approved;
  return repository.filter((r) => r.productId === productId).map(toProductImage);
}

/** Returns the products with the precedence rule applied. Does not mutate its input. */
export function withRepositoryImages(products: Product[], repository: RepoImageRecord[] = repoImageRecords()): Product[] {
  return products.map((product) => ({
    ...product,
    images: resolveProductImages(product.images, repository, product.id),
  }));
}
