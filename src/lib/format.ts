import { hasVerifiedPrice } from "./public-catalogue";
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "Price not captured";
  return inr.format(value);
}

/** Compact form used on slider labels, e.g. ₹1.5L */
export function formatINRCompact(value: number): string {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(value % 100000 === 0 ? 0 : 1)}L`;
  if (value >= 1000) return `₹${Math.round(value / 1000)}K`;
  return `₹${value}`;
}

export function formatValue(value: unknown, unit?: string): string {
  if (value === null || value === undefined) return "Not available in dataset";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return unit ? `${value} ${unit}` : String(value);
  return unit ? `${value} ${unit}` : String(value);
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Display price for a product. Null means no verified price. Sample prices are labelled
 * so they are never presented as verified figures.
 */
export function formatPrice(product: { startingPriceINR: number | null; priceStatus: "sample" | "verified" | "unavailable" }): string {
  // Only a verified price is ever shown. Sample, estimated and unavailable prices read as "not verified".
  if (!hasVerifiedPrice(product)) return "Price not verified";
  return formatINR(product.startingPriceINR);
}
