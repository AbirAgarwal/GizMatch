/**
 * Source rules for the catalogue administrator. Pure functions, so every rule is tested without a database.
 * The database holds the same constraints (source_type, removed_at); this module gives the administrator a
 * clear message before a write is attempted.
 */
import { SMARTPHONE_SPEC_FIELDS } from "./smartphone-specs";
import type { Result } from "./catalogue-validation";

export const SOURCE_TYPES = ["manufacturer", "official_announcement", "independent_publication"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  manufacturer: "Manufacturer specification",
  official_announcement: "Official announcement",
  independent_publication: "Independent publication",
};

/** Product-level fields that a source can support, besides the category's specification fields. */
export const CORE_SOURCE_FIELDS: readonly { key: string; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "model", label: "Model number" },
  { key: "launchedOn", label: "Launch date" },
  { key: "overview", label: "Description" },
  { key: "variants", label: "Exact variants" },
];

/** The fields a source may be recorded as supporting, for a category. Unknown categories have none. */
export function sourceFieldsFor(categoryId: string): { key: string; label: string }[] {
  if (categoryId === "smartphones") {
    return [...CORE_SOURCE_FIELDS, ...SMARTPHONE_SPEC_FIELDS.map((f) => ({ key: f.key, label: f.label }))];
  }
  return [...CORE_SOURCE_FIELDS];
}

export function fieldLabel(categoryId: string, key: string): string {
  return sourceFieldsFor(categoryId).find((f) => f.key === key)?.label ?? key;
}

export interface SourceInput {
  url: string;
  title: string;
  sourceType: SourceType;
  fields: string[];
  checkedOn: string;
  notes: string | null;
}

/** Hosts that only ever mean "placeholder" or "not a real source". A source must be a real page. */
const PLACEHOLDER_HOST = /(^|\.)(example\.(com|org|net)|localhost|invalid|test)$/i;
const PLACEHOLDER_TEXT = /\b(todo|tbd|placeholder|lorem|dummy|fake|xxx)\b/i;

export function validateSourceUrl(value: unknown): Result<string> {
  if (typeof value !== "string" || value.trim() === "") return { ok: false, error: "A source needs a link." };
  const text = value.trim();
  if (text.length > 2000) return { ok: false, error: "The source link is too long." };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "The source link is not a valid address." };
  }
  if (url.protocol !== "https:") return { ok: false, error: "The source link must start with https://." };
  if (url.username || url.password) return { ok: false, error: "The source link must not contain a login." };
  if (PLACEHOLDER_HOST.test(url.hostname) || /^(\d{1,3}\.){3}\d{1,3}$/.test(url.hostname)) {
    return { ok: false, error: "The source link must be a real public page, not a placeholder or an address." };
  }
  return { ok: true, value: url.toString() };
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Checks the part of a source association that an administrator may change after it is attached. */
export function validateProvenanceFields(
  input: Record<string, unknown>,
  allowedFields: string[],
  today: string
): Result<{ fields: string[]; checkedOn: string; notes: string | null }> {
  const checkedOn = typeof input.checkedOn === "string" ? input.checkedOn : "";
  if (!isRealDate(checkedOn)) return { ok: false, error: "The verification date must be a real date in YYYY-MM-DD form." };
  if (checkedOn > today) return { ok: false, error: "The verification date cannot be in the future." };
  if (checkedOn < "2000-01-01") return { ok: false, error: "The verification date is too early to be a real check." };

  if (!Array.isArray(input.fields) || input.fields.length === 0) {
    return { ok: false, error: "Choose at least one field this source supports." };
  }
  const fields = [...new Set(input.fields.map(String))];
  const unknown = fields.filter((f) => !allowedFields.includes(f));
  if (unknown.length > 0) return { ok: false, error: `These fields are not recognised for this product: ${unknown.join(", ")}.` };

  let notes: string | null = null;
  if (input.notes !== undefined && input.notes !== null && input.notes !== "") {
    if (typeof input.notes !== "string" || input.notes.length > 500) return { ok: false, error: "Notes must be 500 characters or fewer." };
    notes = input.notes.trim() || null;
  }
  return { ok: true, value: { fields, checkedOn, notes } };
}

/** Checks a new source association: the link, the name, the type, plus the fields, date and note. */
export function validateSourceInput(input: Record<string, unknown>, allowedFields: string[], today: string): Result<SourceInput> {
  const url = validateSourceUrl(input.url);
  if (!url.ok) return url as Result<never>;

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 3 || title.length > 160) return { ok: false, error: "The source name must be 3 to 160 characters." };
  if (PLACEHOLDER_TEXT.test(title)) return { ok: false, error: "The source name looks like a placeholder. Enter the real publication or manufacturer name." };

  if (!(SOURCE_TYPES as readonly string[]).includes(String(input.sourceType))) {
    return { ok: false, error: "Choose the source type: manufacturer, official announcement or independent publication." };
  }
  const rest = validateProvenanceFields(input, allowedFields, today);
  if (!rest.ok) return rest as Result<never>;
  return { ok: true, value: { url: url.value, title, sourceType: input.sourceType as SourceType, ...rest.value } };
}

export type Provenance = "verified" | "single-source" | "unsupported";

export interface SourceLink {
  fields: string[];
  sourceType: SourceType | null;
}

/**
 * Works out how well each field is supported, from the active sources only.
 * - verified: a manufacturer or official source AND an independent publication both cover the field.
 * - single-source: at least one active source covers it, but the verified condition is not met.
 * - unsupported: no active source covers it. Such a field is never shown as verified.
 * A source with no fields recorded covers the whole record, which is how older records were imported.
 */
export function fieldProvenance(fieldKeys: string[], links: SourceLink[]): Record<string, Provenance> {
  const out: Record<string, Provenance> = {};
  for (const key of fieldKeys) {
    const covering = links.filter((l) => l.fields.length === 0 || l.fields.includes(key));
    if (covering.length === 0) {
      out[key] = "unsupported";
      continue;
    }
    const official = covering.some((l) => l.sourceType === "manufacturer" || l.sourceType === "official_announcement");
    const independent = covering.some((l) => l.sourceType === "independent_publication");
    out[key] = official && independent ? "verified" : "single-source";
  }
  return out;
}

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  verified: "Verified by two source types",
  "single-source": "Single source",
  unsupported: "Not supported by any source",
};
