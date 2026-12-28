/**
 * Checks the built static site (out/) for material that must never be published. Pure functions,
 * no I/O: the caller supplies the file list, so tests can run the same checks on fixtures.
 *
 * What it refuses:
 *   - any file under a products/ folder (the legacy, unlicensed images that were in public/)
 *   - any image file outside branding/, unless it is a repository image listed in product-images.json
 *     (the caller passes those paths; each was licence-checked when it was imported)
 *   - any reference to the legacy /products/ image paths
 *   - privileged or connection credentials (service role, secret keys, database URLs)
 *   - internal verification fields (reviewer, approval, verification status, licence working fields)
 *   - retailer review counts and retailer scores
 *   - any price number that is not a verified price from the snapshot
 */

export interface OutputFile {
  /** Path relative to out/, with forward slashes. */
  path: string;
  /** File contents, or null for a binary file. */
  text: string | null;
}

const IMAGE = /\.(png|jpe?g|webp|gif|svg|ico|avif)$/i;
const ALLOWED_IMAGE_PREFIX = "branding/";

const FORBIDDEN_CREDENTIALS = [/service_role/i, /sb_secret/i, /SUPABASE_SERVICE/, /SUPABASE_DB_URL/, /postgres(ql)?:\/\//i];
const FORBIDDEN_INTERNAL_FIELDS = [
  /approved_by/,
  /approvedBy/,
  /\breviewer\b/,
  /verification_status/,
  /verificationStatus/,
  /identity_status/,
  /identityStatus/,
  /configuration_key/,
  /configurationKey/,
  /permission_source_id/,
  /permissionSourceId/,
  /licence_type/,
  /licenceType/,
];

/** The legacy image folder name, as it would appear in a published path or URL. */
const LEGACY_PATH = /\/products\/(smartphones|laptops|tablets|smartwatches|audio|gaming|accessories)\//;

/** Undo JSON escaping that appears when data is embedded in a script, so one pattern matches both forms. */
function unescapeJson(text: string): string {
  return text.replace(/\\"/g, '"');
}

export function scanStaticOutput(files: OutputFile[], verifiedPrices: number[], allowedImagePaths: string[] = []): string[] {
  const violations: string[] = [];
  const allowedImages = new Set(allowedImagePaths);
  const allowed = new Set(verifiedPrices.map((n) => String(n)));

  for (const file of files) {
    const segments = file.path.split("/");
    if (segments.includes("products")) violations.push(`legacy image folder is published: ${file.path}`);
    if (IMAGE.test(file.path) && !file.path.startsWith(ALLOWED_IMAGE_PREFIX) && !allowedImages.has(file.path)) {
      violations.push(`image outside branding/ is published: ${file.path}`);
    }
    if (file.text === null) continue;

    const text = unescapeJson(file.text);
    if (LEGACY_PATH.test(text)) violations.push(`legacy image path referenced in ${file.path}`);
    for (const pattern of FORBIDDEN_CREDENTIALS) {
      if (pattern.test(text)) violations.push(`credential-like text (${pattern.source}) in ${file.path}`);
    }
    for (const pattern of FORBIDDEN_INTERNAL_FIELDS) {
      if (pattern.test(text)) violations.push(`internal field (${pattern.source}) in ${file.path}`);
    }
    if (/"reviewCount":\s*\d/.test(text)) violations.push(`retailer review count is published in ${file.path}`);
    if (/"retailerId":"[^"]*","score":\s*\d/.test(text)) violations.push(`retailer score is published in ${file.path}`);

    const prices = [...text.matchAll(/"(startingPriceINR|priceINR)":\s*(\d+(?:\.\d+)?)/g)].map((m) => m[2]);
    for (const price of prices) {
      if (!allowed.has(price)) violations.push(`price ${price} is published but is not a verified price (${file.path})`);
    }
  }
  return violations;
}
