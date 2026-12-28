/**
 * The smartphone specification fields an administrator may enter, with their types and limits.
 * Each field is optional. An empty field means "unknown" and is stored as no value, never as a guess.
 * Only smartphone fields are defined here; other categories get their own definitions when they are added.
 */
import type { Result } from "./catalogue-validation";

export type SpecKind = "number" | "text" | "boolean";

export interface SpecFieldDefinition {
  key: string;
  label: string;
  group: string;
  kind: SpecKind;
  min?: number;
  max?: number;
  /** Allowed text values, when the field is a fixed list. */
  options?: readonly string[];
}

export const SMARTPHONE_SPEC_FIELDS: readonly SpecFieldDefinition[] = [
  { key: "processor", label: "Processor", group: "Processor and performance", kind: "text" },
  { key: "processor_family", label: "Processor family", group: "Processor and performance", kind: "text", options: ["Apple", "Snapdragon", "Tensor", "Exynos", "MediaTek"] },
  { key: "display_in", label: "Screen size (in)", group: "Display", kind: "number", min: 3, max: 9 },
  { key: "display_type", label: "Panel type", group: "Display", kind: "text" },
  { key: "refresh_hz", label: "Refresh rate (Hz)", group: "Display", kind: "number", min: 30, max: 240 },
  { key: "ram_gb", label: "RAM (GB), base", group: "Memory and storage", kind: "number", min: 1, max: 32 },
  { key: "storage_gb", label: "Storage (GB), base", group: "Memory and storage", kind: "number", min: 8, max: 2048 },
  { key: "main_camera_mp", label: "Main camera (MP)", group: "Cameras", kind: "number", min: 1, max: 300 },
  { key: "battery_mah", label: "Battery (mAh)", group: "Battery and charging", kind: "number", min: 500, max: 10000 },
  { key: "charging_w", label: "Wired charging (W)", group: "Battery and charging", kind: "number", min: 1, max: 300 },
  { key: "wireless_charging", label: "Wireless charging", group: "Battery and charging", kind: "boolean" },
  { key: "has_5g", label: "5G", group: "Connectivity", kind: "boolean" },
  { key: "weight_g", label: "Weight (g)", group: "Dimensions and build", kind: "number", min: 50, max: 400 },
  { key: "ip_rating", label: "Water and dust rating", group: "Dimensions and build", kind: "text" },
  { key: "os", label: "Operating system at launch", group: "Software", kind: "text", options: ["Android", "iOS"] },
];

const BY_KEY = new Map(SMARTPHONE_SPEC_FIELDS.map((f) => [f.key, f]));

export type SpecValue = number | string | boolean;

/**
 * Checks a submitted set of smartphone specs. Missing, empty or null values become unknown (null), which removes
 * any stored value for that field. Unknown keys and out-of-range values are refused, not silently dropped.
 */
export function validateSmartphoneSpecs(input: Record<string, unknown>): Result<Record<string, SpecValue | null>> {
  const out: Record<string, SpecValue | null> = {};
  for (const key of Object.keys(input)) {
    if (!BY_KEY.has(key)) return { ok: false, error: `"${key}" is not a smartphone specification.` };
  }
  for (const field of SMARTPHONE_SPEC_FIELDS) {
    const raw = input[field.key];
    if (raw === undefined || raw === null || raw === "") {
      out[field.key] = null;
      continue;
    }
    if (field.kind === "boolean") {
      if (typeof raw !== "boolean") return { ok: false, error: `${field.label} must be yes or no.` };
      out[field.key] = raw;
      continue;
    }
    if (field.kind === "number") {
      const n = typeof raw === "string" ? Number(raw) : raw;
      if (typeof n !== "number" || !Number.isFinite(n)) return { ok: false, error: `${field.label} must be a number.` };
      if ((field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) {
        return { ok: false, error: `${field.label} must be between ${field.min} and ${field.max}.` };
      }
      out[field.key] = n;
      continue;
    }
    if (typeof raw !== "string") return { ok: false, error: `${field.label} must be text.` };
    const text = raw.trim();
    if (text.length > 200) return { ok: false, error: `${field.label} is too long.` };
    if (field.options && !field.options.includes(text)) return { ok: false, error: `${field.label} must be one of: ${field.options.join(", ")}.` };
    out[field.key] = text || null;
  }
  return { ok: true, value: out };
}
