import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateLicence, LICENCE_URLS, type LicenceInput } from "../scripts/catalog/licence";

/** A complete, valid cc_by record. Each test changes one thing so the cause of a refusal is clear. */
const CC_BY: LicenceInput = {
  licenceType: "cc_by",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Example.jpg",
  licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  attribution: "Example Photographer",
  retrievedOn: "2026-12-01",
  commercialUseAllowed: true,
  derivativesAllowed: false,
  shareAlikeRequired: false,
  permissionSourceId: null,
};

const PERMISSION_SOURCE = "7d3c1a4e-2b9f-4e8a-9c61-0f5d2a7b8e10";
/** The link of the recorded permission source. Its match with the source row is checked by the database. */
const PERMISSION_LINK = "https://www.example-maker.test/press/permission-letter.pdf";

describe("the complete valid records are accepted", () => {
  it("accepts the official CC BY link", () => {
    expect(evaluateLicence(CC_BY, "display_unchanged").allowed).toBe(true);
  });

  it("accepts a manufacturer permission with a recorded source and that source's link", () => {
    const d = evaluateLicence(
      { ...CC_BY, licenceType: "manufacturer_permission", licenceUrl: PERMISSION_LINK, permissionSourceId: PERMISSION_SOURCE },
      "display_unchanged"
    );
    expect(d.allowed).toBe(true);
  });
});

describe("licence links must be the official ones for the licence type", () => {
  it("refuses a CC BY-SA link on a cc_by licence", () => {
    const d = evaluateLicence({ ...CC_BY, licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/official licence link/);
  });

  it("refuses a CC BY link on a cc_by_sa licence", () => {
    const d = evaluateLicence(
      { ...CC_BY, licenceType: "cc_by_sa", shareAlikeRequired: true },
      "display_unchanged"
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/official licence link/);
  });

  it("refuses a CC0 licence that links to CC BY", () => {
    const d = evaluateLicence({ ...CC_BY, licenceType: "cc0", attribution: "Public source" }, "display_unchanged");
    expect(d.allowed).toBe(false);
  });

  it("refuses an arbitrary https link as proof of any licence", () => {
    const d = evaluateLicence({ ...CC_BY, licenceUrl: "https://example.com/licence-i-promise" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/official licence link/);
  });

  it("refuses a missing licence link for cc_by", () => {
    expect(evaluateLicence({ ...CC_BY, licenceUrl: null }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses a non-commercial link even when the licence type says cc_by", () => {
    const d = evaluateLicence({ ...CC_BY, licenceUrl: "https://creativecommons.org/licenses/by-nc/4.0/" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/non-commercial \(NC\) and no-derivatives \(ND\)/);
  });

  it("refuses a no-derivatives link even when the licence type says cc_by", () => {
    const d = evaluateLicence({ ...CC_BY, licenceUrl: "https://creativecommons.org/licenses/by-nd/4.0/" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/no-derivatives/);
  });

  it("refuses a non-commercial licence type outright", () => {
    const d = evaluateLicence({ ...CC_BY, licenceType: "cc_by_nc_sa" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/not supported/);
  });
});

describe("share-alike must match the licence type", () => {
  it("refuses cc_by recorded as share-alike", () => {
    const d = evaluateLicence({ ...CC_BY, shareAlikeRequired: true }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/cc_by does not carry share-alike/);
  });

  it("refuses cc_by_sa that does not record share-alike", () => {
    const d = evaluateLicence(
      { ...CC_BY, licenceType: "cc_by_sa", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/", shareAlikeRequired: false },
      "display_unchanged"
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/cc_by_sa must record/);
  });
});

describe("manufacturer permission needs a valid permission source", () => {
  const PERMISSION = { ...CC_BY, licenceType: "manufacturer_permission", licenceUrl: PERMISSION_LINK };

  it("refuses a manufacturer permission with no link to its source", () => {
    const d = evaluateLicence({ ...PERMISSION, licenceUrl: null, permissionSourceId: PERMISSION_SOURCE }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/needs the https link of its recorded permission source/);
  });

  it("refuses a manufacturer permission with no source", () => {
    const d = evaluateLicence({ ...PERMISSION, permissionSourceId: null }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/needs a recorded permission source/);
  });

  it("refuses a permission source reference that is not an id", () => {
    const d = evaluateLicence({ ...PERMISSION, permissionSourceId: "https://example.com/permission.pdf" }, "display_unchanged");
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/not a valid source id/);
  });

  it("refuses a manufacturer permission that also claims a Creative Commons link", () => {
    const d = evaluateLicence(
      { ...PERMISSION, licenceUrl: "https://creativecommons.org/licenses/by/4.0/", permissionSourceId: PERMISSION_SOURCE },
      "display_unchanged"
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/must not carry a Creative Commons link/);
  });

  it("refuses a cropped copy under a permission that does not allow derivatives", () => {
    const d = evaluateLicence(
      { ...PERMISSION, derivativesAllowed: false, permissionSourceId: PERMISSION_SOURCE },
      "display_cropped"
    );
    expect(d.allowed).toBe(false);
    expect(d.reasons.join(" ")).toMatch(/derivatives/);
  });
});

describe("unknown or missing rights stay rejected", () => {
  it("refuses a missing licence type", () => {
    expect(evaluateLicence({ ...CC_BY, licenceType: null }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses a missing commercial-use decision", () => {
    expect(evaluateLicence({ ...CC_BY, commercialUseAllowed: null }, "display_unchanged").allowed).toBe(false);
  });

  it("refuses a missing retrieval date", () => {
    expect(evaluateLicence({ ...CC_BY, retrievedOn: null }, "display_unchanged").allowed).toBe(false);
  });
});

describe("the application and the database hold the same official link list", () => {
  const migration = readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "20261223000000_structured_variants_and_provenance.sql"),
    "utf8"
  );
  const start = migration.indexOf("constraint product_images_licence_url_official");
  const end = migration.indexOf("constraint product_images_share_alike_consistent");
  const block = migration.slice(start, end);

  it("the constraint block exists in the migration", () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
  });

  it("every link in the database constraint is an application-approved link, and vice versa", () => {
    // Only the official links: they carry a version (e.g. /4.0/). The constraint's own "not like" pattern
    // (creativecommons.org/%) is not a link and must not be read as one.
    const inDatabase = new Set([...block.matchAll(/https:\/\/creativecommons\.org\/[^'\s)%]*\d\.\d\//g)].map((m) => m[0]));
    const inApplication = new Set(Object.values(LICENCE_URLS).flat());
    expect([...inDatabase].sort()).toEqual([...inApplication].sort());
  });

  it("no non-commercial or no-derivatives link is in either list", () => {
    for (const url of [...Object.values(LICENCE_URLS).flat()]) {
      expect(url).not.toMatch(/-(nc|nd)\//);
    }
  });
});
