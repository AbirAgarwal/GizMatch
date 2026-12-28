import { describe, expect, it } from "vitest";
import {
  applyChange, nextFileName, sniffImageType, validateAddChange, validateDate, validateEvidenceUrl, validateFileSize,
  validateImageDimensions, validateImageUrl, validateLicence, validateReorderChange, validateRemoveChange,
  type ProposalChange,
} from "../src/lib/image-proposals";
import { resolveProductImages, toProductImage, type RepoImageRecord } from "../src/lib/repo-images";

const TODAY = "2026-12-28";
const PID = "google-pixel-8a";
const known = new Set([PID, "apple-iphone-15"]);
const exists = () => true;

const base = {
  productId: PID,
  imageUrl: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Pixel_8a.jpg/1200px-Pixel_8a.jpg",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Pixel_8a.jpg",
  creator: "Miyako Fujimiya",
  license: "CC BY 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  attribution: "Pixel 8a by Miyako Fujimiya, CC BY 4.0, via Wikimedia Commons",
  alt: "Google Pixel 8a smartphone",
  verifiedOn: "2026-12-27",
  evidenceNote: "Licence shown on the Commons file page, checked today",
};

const rec = (file: string, productId = PID): RepoImageRecord => ({
  productId, file, alt: `alt ${file}`, sourceUrl: "https://commons.wikimedia.org/wiki/File:X.jpg", creator: "Creator Name",
  license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", attribution: "X by Creator Name, CC0",
  retrievedOn: "2026-12-01", verifiedOn: "2026-12-01",
});

describe("licence validation", () => {
  it("accepts the confirmed licences with their official URLs", () => {
    expect(validateLicence("CC0", "https://creativecommons.org/publicdomain/zero/1.0/").ok).toBe(true);
    expect(validateLicence("Public domain", "https://creativecommons.org/publicdomain/mark/1.0/").ok).toBe(true);
    expect(validateLicence("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/").ok).toBe(true);
  });

  it("refuses share-alike, non-commercial, no-derivatives and all-rights-reserved", () => {
    for (const name of ["CC BY-SA 4.0", "CC BY-NC 4.0", "CC BY-ND 4.0", "All rights reserved", "Fair use", "", "cc0"]) {
      expect(validateLicence(name, "https://creativecommons.org/licenses/by-sa/4.0/").ok).toBe(false);
    }
  });

  it("refuses an accepted name with the wrong licence URL", () => {
    const r = validateLicence("CC BY 4.0", "https://example.com/licence");
    expect(r.ok).toBe(false);
  });
});

describe("URL and file validation", () => {
  it("accepts only https image addresses on an allowed host", () => {
    expect(validateImageUrl(base.imageUrl).ok).toBe(true);
    expect(validateImageUrl("http://upload.wikimedia.org/a.jpg").ok).toBe(false);
    expect(validateImageUrl("https://evil.example.com/a.jpg").ok).toBe(false);
    expect(validateImageUrl("https://user:pw@upload.wikimedia.org/a.jpg").ok).toBe(false);
    expect(validateImageUrl("https://upload.wikimedia.org:8443/a.jpg").ok).toBe(false);
    expect(validateImageUrl("https://upload.wikimedia.org/a.html").ok).toBe(false);
    expect(validateImageUrl("https://upload.wikimedia.org/../../etc/a.jpg").ok).toBe(false);
  });

  it("requires the licence evidence to be a Commons file page", () => {
    expect(validateEvidenceUrl(base.sourceUrl).ok).toBe(true);
    expect(validateEvidenceUrl("https://www.gsmarena.com/x.php").ok).toBe(false);
    expect(validateEvidenceUrl("http://commons.wikimedia.org/wiki/File:A.jpg").ok).toBe(false);
  });

  it("recognises only JPEG, PNG and WebP by their bytes", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]);
    expect(sniffImageType(jpeg)).toBe("jpeg");
    expect(sniffImageType(png)).toBe("png");
    expect(sniffImageType(webp)).toBe("webp");
    expect(sniffImageType(new Uint8Array(Buffer.from("<html><body>not an image</body></html>")))).toBeNull();
    expect(sniffImageType(new Uint8Array(Buffer.from("GIF89a..........")))).toBeNull();
    expect(sniffImageType(new Uint8Array([0, 1, 2]))).toBeNull();
  });

  it("refuses empty and oversized uploads, and undersized or huge images", () => {
    expect(validateFileSize(0).ok).toBe(false);
    expect(validateFileSize(13 * 1024 * 1024).ok).toBe(false);
    expect(validateFileSize(2 * 1024 * 1024).ok).toBe(true);
    expect(validateImageDimensions(600, 800).ok).toBe(false);
    expect(validateImageDimensions(9000, 9000).ok).toBe(false);
    expect(validateImageDimensions(1200, 900).ok).toBe(true);
  });

  it("refuses future and non-existent dates", () => {
    expect(validateDate("2027-01-01", "d", TODAY).ok).toBe(false);
    expect(validateDate("2026-02-30", "d", TODAY).ok).toBe(false);
    expect(validateDate("2026-12-27", "d", TODAY).ok).toBe(true);
  });
});

describe("add proposals", () => {
  it("accepts a complete, valid request", () => {
    const r = validateAddChange({ ...base }, TODAY);
    expect(r.ok).toBe(true);
  });

  it("refuses a request missing the creator or with an unaccepted licence", () => {
    expect(validateAddChange({ ...base, creator: "" }, TODAY).ok).toBe(false);
    expect(validateAddChange({ ...base, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" }, TODAY).ok).toBe(false);
  });
});

describe("applying changes to the registry", () => {
  it("adds a new image at the end with the next free file name", () => {
    const records = [rec(`${PID}-1.webp`)];
    const change = (validateAddChange({ ...base }, TODAY) as { ok: true; value: ProposalChange }).value;
    const next = applyChange(records, change, known, exists);
    expect(next.ok).toBe(true);
    if (next.ok) expect(next.value.map((r) => r.file)).toEqual([`${PID}-1.webp`, `${PID}-2.webp`]);
  });

  it("reorders a product's images so the chosen one becomes primary", () => {
    const records = [rec(`${PID}-1.webp`), rec(`${PID}-2.webp`), rec("apple-iphone-15-1.webp", "apple-iphone-15")];
    const order = validateReorderChange({ productId: PID, files: [`${PID}-2.webp`, `${PID}-1.webp`] }, [`${PID}-1.webp`, `${PID}-2.webp`]);
    expect(order.ok).toBe(true);
    if (!order.ok) return;
    const next = applyChange(records, order.value, known, exists);
    expect(next.ok).toBe(true);
    if (next.ok) {
      expect(next.value.filter((r) => r.productId === PID).map((r) => r.file)).toEqual([`${PID}-2.webp`, `${PID}-1.webp`]);
      expect(next.value.find((r) => r.productId === "apple-iphone-15")?.file).toBe("apple-iphone-15-1.webp");
    }
  });

  it("refuses an order that drops or duplicates an image", () => {
    const current = [`${PID}-1.webp`, `${PID}-2.webp`];
    expect(validateReorderChange({ productId: PID, files: [`${PID}-1.webp`] }, current).ok).toBe(false);
    expect(validateReorderChange({ productId: PID, files: [`${PID}-1.webp`, `${PID}-1.webp`] }, current).ok).toBe(false);
  });

  it("removes an image, and the public list no longer shows it", () => {
    const records = [rec(`${PID}-1.webp`), rec(`${PID}-2.webp`)];
    const remove = validateRemoveChange({ productId: PID, file: `${PID}-1.webp`, reason: "wrong product photo" });
    expect(remove.ok).toBe(true);
    if (!remove.ok) return;
    const next = applyChange(records, remove.value, known, exists);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const shown = resolveProductImages([], next.value, PID).map((i) => i.src);
    expect(shown).toEqual([`/catalogue-images/${PID}-2.webp`]);
    expect(shown).not.toContain(`/catalogue-images/${PID}-1.webp`);
  });

  it("refuses to remove an image that is not in the registry for that product", () => {
    const remove = validateRemoveChange({ productId: PID, file: `${PID}-9.webp`, reason: "not there at all" });
    if (!remove.ok) throw new Error("fixture invalid");
    expect(applyChange([rec(`${PID}-1.webp`)], remove.value, known, exists).ok).toBe(false);
  });

  it("a primary image set in the registry is the first one served publicly", () => {
    const records = [rec(`${PID}-1.webp`), rec(`${PID}-2.webp`)];
    const served = resolveProductImages([], records, PID);
    expect(served[0].src).toBe(`/catalogue-images/${PID}-1.webp`);
    expect(toProductImage(records[1]).reviewStatus).toBe("approved");
  });

  it("chooses the next free file name even after a removal", () => {
    expect(nextFileName([rec(`${PID}-1.webp`), rec(`${PID}-2.webp`)], PID)).toBe(`${PID}-3.webp`);
    expect(nextFileName([rec(`${PID}-2.webp`)], PID)).toBe(`${PID}-1.webp`);
  });
});
