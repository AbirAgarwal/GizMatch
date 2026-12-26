/**
 * Date ranges for the admin analytics. Storage is UTC. A custom range is whole calendar days in India
 * Standard Time (IST, a fixed +05:30 offset with no daylight saving), because the admin displays IST.
 */
export const RANGE_PRESETS = ["day", "week", "month", "custom"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export interface DateRange {
  preset: RangePreset;
  label: string;
  start: Date; // inclusive
  end: Date; // exclusive
  from: string; // YYYY-MM-DD (IST), for the form
  to: string; // YYYY-MM-DD (IST), inclusive
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CUSTOM_DAYS = 366;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Midnight IST at the start of the given calendar date, as a UTC instant. */
function istMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
}

/** The IST calendar date (YYYY-MM-DD) for a UTC instant. */
export function istDateString(instant: Date): string {
  const shifted = new Date(instant.getTime() + IST_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

function parseDate(value: string): { y: number; m: number; d: number } | null {
  const match = DATE.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function resolveRange(
  params: { range?: string; from?: string; to?: string },
  nowMs: number
): DateRange | { error: string } {
  const now = new Date(nowMs);
  const preset = (RANGE_PRESETS as readonly string[]).includes(params.range ?? "") ? (params.range as RangePreset) : "week";

  if (preset !== "custom") {
    const days = preset === "day" ? 1 : preset === "week" ? 7 : 30;
    const start = new Date(nowMs - days * DAY_MS);
    const label = preset === "day" ? "Last 24 hours" : preset === "week" ? "Last 7 days" : "Last 30 days";
    // The end is a day in the future so that rows stamped by the database clock, which can be a few milliseconds ahead of this server, are counted.
    const end = new Date(nowMs + DAY_MS);
    return { preset, label, start, end, from: istDateString(start), to: istDateString(now) };
  }

  const from = parseDate(params.from ?? "");
  const to = parseDate(params.to ?? "");
  if (!from || !to) return { error: "Enter both dates as YYYY-MM-DD." };
  const start = istMidnight(from.y, from.m, from.d);
  const end = new Date(istMidnight(to.y, to.m, to.d).getTime() + DAY_MS);
  if (end <= start) return { error: "The end date must be on or after the start date." };
  if ((end.getTime() - start.getTime()) / DAY_MS > MAX_CUSTOM_DAYS) return { error: `A custom range can cover at most ${MAX_CUSTOM_DAYS} days.` };
  if (start.getTime() > nowMs) return { error: "The start date cannot be in the future." };
  const fromStr = `${from.y}-${String(from.m).padStart(2, "0")}-${String(from.d).padStart(2, "0")}`;
  const toStr = `${to.y}-${String(to.m).padStart(2, "0")}-${String(to.d).padStart(2, "0")}`;
  return { preset, label: `${fromStr} to ${toStr} (IST)`, start, end, from: fromStr, to: toStr };
}
