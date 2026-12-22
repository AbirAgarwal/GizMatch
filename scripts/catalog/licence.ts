/**
 * Image licence evaluation. Pure functions, no I/O.
 *
 * An image may be approved for the public site only when its licence clearly allows the way it
 * will be used. Anything uncertain is rejected, not approved on a guess.
 *
 * Supported licences (anything else is rejected as an unknown or incompatible licence):
 *   cc_by                   CC BY: attribution required; commercial use and changes permitted.
 *   cc_by_sa                CC BY-SA: as CC BY, and a changed copy must carry the same licence.
 *   cc0                     CC0: no conditions.
 *   public_domain           Public domain: no conditions. Marked with an official public-domain
 *                           mark or CC0 link.
 *   manufacturer_permission Written permission from the rights holder. The permission must be
 *                           recorded as a source (permissionSourceId), and it is not checked by
 *                           this code: a reviewer confirms the document before approval.
 *
 * A licence type is accepted only with one of the official URLs in LICENCE_URLS. An arbitrary
 * https link is not proof of a licence. Non-commercial (-NC) and no-derivatives (-ND) licences are
 * not in the list, so they are refused. The database constraint product_images_licence_url_official
 * uses the same list; a test checks the two stay identical.
 *
 * Intended uses:
 *   display_unchanged       The file is shown exactly as stored.
 *   display_cropped         The file is cropped or otherwise changed before it is shown (a derivative).
 */

export const SUPPORTED_LICENCES = ["cc_by", "cc_by_sa", "cc0", "public_domain", "manufacturer_permission"] as const;
export type LicenceType = (typeof SUPPORTED_LICENCES)[number];
export const INTENDED_USES = ["display_unchanged", "display_cropped"] as const;
export type IntendedUse = (typeof INTENDED_USES)[number];

/** The only licence links accepted for each licence type. Mirrored in the database migration. */
export const LICENCE_URLS: Record<Exclude<LicenceType, "manufacturer_permission">, readonly string[]> = {
  cc_by: ["https://creativecommons.org/licenses/by/4.0/", "https://creativecommons.org/licenses/by/3.0/"],
  cc_by_sa: ["https://creativecommons.org/licenses/by-sa/4.0/", "https://creativecommons.org/licenses/by-sa/3.0/"],
  cc0: ["https://creativecommons.org/publicdomain/zero/1.0/"],
  public_domain: ["https://creativecommons.org/publicdomain/mark/1.0/", "https://creativecommons.org/publicdomain/zero/1.0/"],
};

export interface LicenceInput {
  licenceType: string | null;
  sourceUrl: string | null;
  licenceUrl: string | null;
  attribution: string | null;
  retrievedOn: string | null;
  commercialUseAllowed: boolean | null;
  derivativesAllowed: boolean | null;
  shareAlikeRequired: boolean | null;
  /** The product_images.permission_source_id of a manufacturer_permission image (a sources row id). */
  permissionSourceId?: string | null;
}

export interface LicenceDecision {
  allowed: boolean;
  /** Why the image is refused. Empty when allowed. */
  reasons: string[];
  /** What must stay true on the public site if the image is shown. Empty when there is none. */
  conditions: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Any link that marks a non-commercial or no-derivatives licence, whatever the licence type says. */
const RESTRICTIVE = /-(nc|nd)(-|\/|$)/i;

export function isSupportedLicence(value: string | null): value is LicenceType {
  return value !== null && (SUPPORTED_LICENCES as readonly string[]).includes(value);
}

export function evaluateLicence(input: LicenceInput, intendedUse: string): LicenceDecision {
  const reasons: string[] = [];
  const conditions: string[] = [];

  if (!INTENDED_USES.includes(intendedUse as IntendedUse)) {
    reasons.push(`intended use "${intendedUse}" is not recognised`);
    return { allowed: false, reasons, conditions };
  }
  if (!isSupportedLicence(input.licenceType)) {
    reasons.push(input.licenceType ? `licence "${input.licenceType}" is not supported` : "licence type is unknown; rights are uncertain");
    return { allowed: false, reasons, conditions };
  }
  const licence = input.licenceType;

  if (input.licenceUrl && RESTRICTIVE.test(input.licenceUrl)) {
    reasons.push("non-commercial (NC) and no-derivatives (ND) licences are not accepted");
  }
  if (!input.sourceUrl || !input.sourceUrl.startsWith("https://")) reasons.push("source link must be https");
  if (!input.retrievedOn || !DATE.test(input.retrievedOn)) reasons.push("retrieval date is required (YYYY-MM-DD)");
  if (!input.attribution?.trim()) reasons.push("attribution text is required");
  if (input.commercialUseAllowed !== true) reasons.push("commercial use must be confirmed as permitted");
  if (input.derivativesAllowed === null) reasons.push("derivatives permission must be recorded (true or false)");
  if (input.shareAlikeRequired === null) reasons.push("share-alike requirement must be recorded (true or false)");

  if (licence === "manufacturer_permission") {
    // The link is the recorded permission source's link (the database checks the match). It is not a
    // Creative Commons link: a CC URL cannot stand in for a manufacturer's written permission.
    if (!input.licenceUrl || !input.licenceUrl.startsWith("https://")) {
      reasons.push("manufacturer_permission needs the https link of its recorded permission source");
    } else if (input.licenceUrl.startsWith("https://creativecommons.org/")) {
      reasons.push("manufacturer_permission must not carry a Creative Commons link");
    }
    const ref = input.permissionSourceId ?? null;
    if (!ref) reasons.push("manufacturer_permission needs a recorded permission source");
    else if (!UUID.test(ref)) reasons.push("permission source reference is not a valid source id");
  } else {
    const official = LICENCE_URLS[licence];
    if (!input.licenceUrl || !official.includes(input.licenceUrl)) {
      reasons.push(`${licence} needs the official licence link (${official.join(" or ")}); other links are not accepted`);
    }
    if (licence === "cc_by" && input.shareAlikeRequired !== false) {
      reasons.push("cc_by does not carry share-alike; record share-alike as false");
    }
    if (licence === "cc_by_sa" && input.shareAlikeRequired !== true) {
      reasons.push("cc_by_sa must record that share-alike applies");
    }
  }

  if (intendedUse === "display_cropped") {
    if (input.derivativesAllowed !== true) reasons.push("a cropped or changed copy needs permission to make derivatives");
    if (licence === "cc_by_sa") conditions.push("publish the changed copy under the same licence (CC BY-SA)");
  }

  if (licence === "cc_by" || licence === "cc_by_sa") {
    conditions.push("show the attribution text and the licence link wherever the image appears");
  }
  if (licence === "manufacturer_permission") conditions.push("keep the written permission on file at the permission source");

  return { allowed: reasons.length === 0, reasons, conditions };
}
