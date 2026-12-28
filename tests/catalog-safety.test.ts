import { describe, expect, it } from "vitest";
import { loadValidatedCatalog } from "../scripts/catalog/model";
import { evaluateLicence, type LicenceInput } from "../scripts/catalog/licence";
import { configurationKey, parseVariantLabel } from "../scripts/catalog/sync";
import { hasAnyVerifiedPrice, publicLeaks, publicProduct } from "@/lib/public-catalogue";
import { formatPrice } from "@/lib/format";
import { applyFilters, EMPTY_FILTERS } from "@/lib/filters";
import { CATEGORY_CONFIG } from "@/lib/catalog";
import type { Product } from "@/types";

const json = loadValidatedCatalog().canonical;
const sample = json[0];

describe("public projection", () => {
  it("removes every unverified starting price and variant price, and keeps every key", () => {
    const pub = publicProduct(sample);
    expect(pub.startingPriceINR).toBeNull();
    expect(pub.priceStatus).toBe("unavailable");
    expect(pub.variants.every((v) => v.priceINR === null)).toBe(true);
    expect(pub.variants.map((v) => v.label)).toEqual(sample.variants?.map((v) => v.label));
    expect(Object.keys(pub).sort()).toEqual(Object.keys(sample).sort());
  });

  it("removes unapproved images, whatever their status", () => {
    // The legacy collection was removed, so the fixture carries its own unapproved image.
    const unapproved: Product = {
      ...sample,
      images: [
        { src: "/unapproved/example.png", storageBucket: null, storagePath: null, alt: sample.name, sourceUrl: null,
          credit: null, license: null, licenseUrl: null, reviewStatus: "legacy_unverified" },
        { src: "/pending/example.png", storageBucket: null, storagePath: null, alt: sample.name, sourceUrl: null,
          credit: null, license: null, licenseUrl: null, reviewStatus: "pending" },
      ],
    };
    expect(unapproved.images.length).toBe(2);
    expect(publicProduct(unapproved).images).toEqual([]);
  });

  it("removes retailer scores and review counts but keeps the listing link", () => {
    const withRating: Product = {
      ...sample,
      retailerIds: ["amazon-in"],
      retailerRatings: [{ retailerId: "amazon-in", score: 4.5, reviewCount: 120, productUrl: "https://example.com/p", lastVerified: "2026-01-01" }],
    };
    const [rating] = publicProduct(withRating).retailerRatings;
    expect(rating.score).toBeNull();
    expect(rating.reviewCount).toBeNull();
    expect(rating.productUrl).toBe("https://example.com/p");
  });

  it("keeps a verified price", () => {
    const verified: Product = { ...sample, startingPriceINR: 79900, priceStatus: "verified" };
    expect(publicProduct(verified).startingPriceINR).toBe(79900);
  });

  it("the projected product has no leak", () => {
    for (const p of json) expect(publicLeaks(publicProduct(p))).toEqual([]);
  });

  it("the unprojected JSON product does leak, so the check is not vacuous", () => {
    expect(publicLeaks({ ...sample, startingPriceINR: 79900, priceStatus: "sample" }).length).toBeGreaterThan(0);
  });

  it("reports that no product has a verified price in the current catalogue", () => {
    expect(hasAnyVerifiedPrice(json.map(publicProduct))).toBe(false);
  });
});

describe("price display", () => {
  it("shows 'Price not verified' for a sample price instead of the amount", () => {
    expect(formatPrice({ startingPriceINR: 79900, priceStatus: "sample" })).toBe("Price not verified");
  });

  it("shows the amount only for a verified price", () => {
    expect(formatPrice({ startingPriceINR: 79900, priceStatus: "verified" })).toContain("79,900");
  });
});

describe("budget and sort controls depend on verified prices", () => {
  const phones = json.filter((p) => p.categoryId === "smartphones").map(publicProduct);
  const defs = CATEGORY_CONFIG.smartphones.filters;

  it("a budget does not empty the list when no price is verified", () => {
    const out = applyFilters(phones, { ...EMPTY_FILTERS, budgetMax: 10000 }, defs);
    expect(out).toHaveLength(phones.length);
  });
});

describe("licence evaluation", () => {
  const base: LicenceInput = {
    licenceType: "cc_by",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
    licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
    attribution: "Example Photographer",
    retrievedOn: "2026-12-01",
    commercialUseAllowed: true,
    derivativesAllowed: false,
    shareAlikeRequired: false,
  };

  it("allows CC BY shown unchanged, with a condition to show attribution", () => {
    const d = evaluateLicence(base, "display_unchanged");
    expect(d.allowed).toBe(true);
    expect(d.conditions.join(" ")).toMatch(/attribution/);
  });

  it("refuses CC BY when the image is cropped and derivatives are not permitted", () => {
    const d = evaluateLicence(base, "display_cropped");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/derivatives/);
  });

  it("allows CC BY-SA cropped when derivatives are permitted, and requires the same licence", () => {
    const sa = { ...base, licenceType: "cc_by_sa", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", derivativesAllowed: true, shareAlikeRequired: true };
    const d = evaluateLicence(sa, "display_cropped");
    expect(d.allowed).toBe(true);
    expect(d.conditions.join(" ")).toMatch(/same licence/);
  });

  it("refuses CC BY-SA that does not record share-alike", () => {
    const d = evaluateLicence({ ...base, licenceType: "cc_by_sa", shareAlikeRequired: false }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/share-alike/);
  });

  it("allows CC0 without attribution text only if one is still recorded", () => {
    const cc0 = { ...base, licenceType: "cc0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/" };
    expect(evaluateLicence({ ...cc0, attribution: null }, "display_unchanged").allowed).toBe(false);
    expect(evaluateLicence({ ...cc0, attribution: "Public source" }, "display_unchanged").allowed).toBe(true);
  });

  it("allows public domain when marked with an official link and recorded with a source", () => {
    const pd = { ...base, licenceType: "public_domain", licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/", attribution: "Public domain" };
    expect(evaluateLicence(pd, "display_unchanged").allowed).toBe(true);
  });

  it("allows manufacturer permission for a cropped copy only when derivatives are permitted in writing", () => {
    const permitted = {
      ...base,
      licenceType: "manufacturer_permission",
      licenceUrl: "https://www.example-maker.test/press/permission-letter.pdf",
      derivativesAllowed: true,
      permissionSourceId: "7d3c1a4e-2b9f-4e8a-9c61-0f5d2a7b8e10",
    };
    expect(evaluateLicence(permitted, "display_cropped").allowed).toBe(true);
    expect(evaluateLicence({ ...permitted, derivativesAllowed: false }, "display_cropped").allowed).toBe(false);
  });

  it("refuses an unknown licence, so uncertain rights are never approved", () => {
    const d = evaluateLicence({ ...base, licenceType: null }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/uncertain/);
  });

  it("refuses a non-commercial licence, which is not in the supported list", () => {
    const d = evaluateLicence({ ...base, licenceType: "cc_by_nc" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/not supported/);
  });

  it("refuses a source link that is not https", () => {
    expect(evaluateLicence({ ...base, sourceUrl: "http://example.com/x" }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses a licence without a retrieval date", () => {
    expect(evaluateLicence({ ...base, retrievedOn: null }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses an image whose commercial use is not confirmed", () => {
    expect(evaluateLicence({ ...base, commercialUseAllowed: null }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses an intended use it does not recognise", () => {
    expect(evaluateLicence(base, "print_poster").allowed).toBe(false);
  });
});

describe("variant identity helpers", () => {
  it("builds the same configuration key for the same label, whatever the spacing and case", () => {
    expect(configurationKey("  8GB+128GB ")).toBe("label:8gb+128gb");
    expect(configurationKey("8GB  +  128GB")).toBe("label:8gb + 128gb");
  });

  it("reads RAM and storage from a label, and marks them as parsed, not verified", () => {
    expect(parseVariantLabel("8GB+128GB")).toEqual({ ram_gb: 8, storage_gb: 128, parse_status: "parsed_from_label" });
  });

  it("converts terabytes of storage to gigabytes", () => {
    expect(parseVariantLabel("12GB+1TB").storage_gb).toBe(1024);
  });

  it("leaves a label it cannot read as unknown rather than guessing", () => {
    expect(parseVariantLabel("Standard edition")).toEqual({ ram_gb: null, storage_gb: null, parse_status: "unparsed" });
  });
});
