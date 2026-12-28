import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scanStaticOutput, type OutputFile } from "../scripts/catalog/static-output";
import { repoImageRecords } from "../src/lib/repo-images";

/** Text that is clean on its own. Each test adds one forbidden thing, so a failure names its cause. */
const CLEAN: OutputFile = { path: "index.html", text: "<html><body>GizMatch</body></html>" };

describe("the static-output checker refuses each forbidden kind of material", () => {
  it("passes clean output", () => {
    expect(scanStaticOutput([CLEAN], [])).toEqual([]);
  });

  it("refuses any file in a products folder (the legacy images)", () => {
    const v = scanStaticOutput([{ path: "products/smartphones/apple-iphone-16.png", text: null }], []);
    expect(v.join(" ")).toMatch(/legacy image folder is published/);
  });

  it("refuses a published image outside branding/", () => {
    const v = scanStaticOutput([{ path: "hero/photo.jpg", text: null }], []);
    expect(v.join(" ")).toMatch(/image outside branding/);
  });

  it("allows the GizMatch brand assets under branding/", () => {
    expect(scanStaticOutput([{ path: "branding/logo/GizMatch_Primary_Light_Exact.png", text: null }], [])).toEqual([]);
  });

  it("refuses a reference to a legacy /products/ image path", () => {
    const v = scanStaticOutput([{ path: "a.txt", text: '{"src":"/products/smartphones/apple-iphone-16.png"}' }], []);
    expect(v.join(" ")).toMatch(/legacy image path/);
  });

  it.each([
    ["the service role name", "service_role key"],
    ["a secret key marker", "sb_secret_abc"],
    ["a database URL", "postgresql://user:pw@host/db"],
    ["the database URL variable", "SUPABASE_DB_URL"],
  ])("refuses %s", (_label, text) => {
    expect(scanStaticOutput([{ path: "chunk.js", text }], []).length).toBeGreaterThan(0);
  });

  it.each([
    "approved_by",
    "approvedBy",
    "reviewer",
    "verification_status",
    "verificationStatus",
    "identity_status",
    "configuration_key",
    "permission_source_id",
    "licence_type",
  ])("refuses the internal field %s", (field) => {
    const v = scanStaticOutput([{ path: "page.txt", text: `{"${field}":"x"}` }], []);
    expect(v.join(" ")).toMatch(/internal field/);
  });

  it("refuses a published retailer review count", () => {
    const v = scanStaticOutput([{ path: "p.txt", text: '{"retailerId":"amazon-in","score":null,"reviewCount":120}' }], []);
    expect(v.join(" ")).toMatch(/review count/);
  });

  it("refuses a published retailer score", () => {
    const v = scanStaticOutput([{ path: "p.txt", text: '{"retailerId":"amazon-in","score":4.5,"reviewCount":null}' }], []);
    expect(v.join(" ")).toMatch(/retailer score/);
  });

  it("allows a null retailer score and count", () => {
    const v = scanStaticOutput([{ path: "p.txt", text: '{"retailerId":"amazon-in","score":null,"reviewCount":null}' }], []);
    expect(v).toEqual([]);
  });

  it("refuses a price that is not one of the verified prices", () => {
    const v = scanStaticOutput([{ path: "p.txt", text: '{"startingPriceINR":79900,"priceStatus":"sample"}' }], []);
    expect(v.join(" ")).toMatch(/price 79900 is published but is not a verified price/);
  });

  it("refuses a variant price that is not verified, even inside escaped script data", () => {
    const escaped = 'x=\\"priceINR\\":54999';
    const v = scanStaticOutput([{ path: "chunk.js", text: escaped }], []);
    expect(v.join(" ")).toMatch(/54999/);
  });

  it("allows a price that is one of the verified prices", () => {
    const v = scanStaticOutput([{ path: "p.txt", text: '{"startingPriceINR":79900}' }], [79900]);
    expect(v).toEqual([]);
  });
});

describe("the unlicensed legacy images are removed from the repository", () => {
  const root = process.cwd();

  it("public/products does not exist, so the build cannot copy the legacy images", () => {
    expect(existsSync(path.join(root, "public", "products"))).toBe(false);
  });

  it("the archive of legacy images is gone: no archived copy remains in the repository", () => {
    expect(existsSync(path.join(root, "archive", "legacy-product-images"))).toBe(false);
  });

  it("no source file refers to the public/products folder as a live path", () => {
    // Source code may name the legacy paths as identifiers (they are hidden), but must not load them.
    const sources = [path.join(root, "src", "components"), path.join(root, "src", "app"), path.join(root, "src", "lib")];
    const offenders: string[] = [];
    const scan = (d: string) => {
      for (const e of readdirSync(d)) {
        const full = path.join(d, e);
        if (statSync(full).isDirectory()) scan(full);
        else if (/\.(tsx?|jsx?)$/.test(e) && /["'`]\/products\//.test(readFileSync(full, "utf8"))) offenders.push(full);
      }
    };
    sources.forEach((d) => existsSync(d) && scan(d));
    expect(offenders).toEqual([]);
  });
});

describe("the build output contains none of the forbidden material", () => {
  // Same folders as scripts/catalog/verify-static-output.ts: prerendered pages, static assets and public/.
  const roots = [
    path.join(process.cwd(), ".next", "server", "app"),
    path.join(process.cwd(), ".next", "static"),
    path.join(process.cwd(), "public"),
  ];

  /** Reads every file under the given folders into the checker's form. */
  function readOut(dir: string, base = dir): OutputFile[] {
    const files: OutputFile[] = [];
    for (const e of readdirSync(dir)) {
      const full = path.join(dir, e);
      if (statSync(full).isDirectory()) files.push(...readOut(full, base));
      else {
        const rel = path.relative(base, full).split(path.sep).join("/");
        const binary = /\.(png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|otf|eot|mp4|webm|pdf)$/i.test(e);
        files.push({ path: rel, text: binary ? null : readFileSync(full, "utf8") });
      }
    }
    return files;
  }

  // Runs only after `npm run build` has produced the output. Skipped otherwise, and reported as skipped.
  it.skipIf(!roots.every((r) => existsSync(r)))("the build output passes every check", () => {
    const snapshot = path.join(process.cwd(), "src", "generated", "catalog.snapshot.json");
    const data = JSON.parse(readFileSync(snapshot, "utf8")) as {
      products: { priceStatus: string; startingPriceINR: number | null; variants: { priceINR: number | null }[] }[];
    };
    const verified: number[] = [];
    for (const p of data.products) {
      if (p.priceStatus === "verified" && p.startingPriceINR !== null) verified.push(p.startingPriceINR);
      for (const v of p.variants) if (p.priceStatus === "verified" && v.priceINR !== null) verified.push(v.priceINR);
    }
    const allowed = repoImageRecords().map((r) => `catalogue-images/${r.file}`);
    expect(scanStaticOutput(roots.flatMap((r) => readOut(r)), verified, allowed)).toEqual([]);
  });
});

describe("repository images in the build output", () => {
  it("refuses an image outside branding/ that the registry does not list", () => {
    const violations = scanStaticOutput([{ path: "catalogue-images/unlisted.webp", text: null }], [], []);
    expect(violations.join(" ")).toMatch(/image outside branding/);
  });
  it("allows an image the registry lists", () => {
    const violations = scanStaticOutput([{ path: "catalogue-images/listed.webp", text: null }], [], ["catalogue-images/listed.webp"]);
    expect(violations).toEqual([]);
  });
});
