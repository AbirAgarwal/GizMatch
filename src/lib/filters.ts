import type { FilterDefinition, Product, SpecValue } from "@/types";
import { getBrandName } from "@/lib/data";
import type { SortValue } from "@/lib/catalog";
import { hasAnyVerifiedPrice, hasVerifiedPrice } from "@/lib/public-catalogue";

export interface FilterState {
  budgetMin: number | null;
  budgetMax: number | null;
  brands: string[];
  status: "all" | "current" | "discontinued";
  ratedOnly: boolean;
  /** Keyed by FilterDefinition.key. Select: value string. Range: threshold string. Boolean: "yes". */
  values: Record<string, string>;
}

export const EMPTY_FILTERS: FilterState = {
  budgetMin: null,
  budgetMax: null,
  brands: [],
  status: "all",
  ratedOnly: false,
  values: {},
};

export interface ActiveFilterChip {
  key: string;
  label: string;
}

function matchesDefinition(p: Product, def: FilterDefinition, selected: string): boolean {
  const raw: SpecValue | SpecValue[] | undefined = def.get(p);
  if (def.type === "boolean") {
    return raw === true;
  }
  if (raw === undefined || raw === null) return false;
  if (def.type === "range") {
    const threshold = Number(selected);
    return typeof raw === "number" && raw >= threshold;
  }
  // select
  if (def.key === "compatibility" && raw === "Both") return true;
  return String(raw) === selected;
}

export function applyFilters(products: Product[], state: FilterState, defs: FilterDefinition[]): Product[] {
  const activeDefs = defs.filter((d) => state.values[d.key] !== undefined && state.values[d.key] !== "");
  // The budget applies only when the catalogue has at least one verified price. Otherwise it is
  // ignored, so a budget cannot silently empty the list.
  const budgetAvailable = hasAnyVerifiedPrice(products);
  const budgetMin = budgetAvailable ? state.budgetMin : null;
  const budgetMax = budgetAvailable ? state.budgetMax : null;
  return products.filter((p) => {
    // A budget can only be applied to a product with a verified price.
    const hasBudget = budgetMin !== null || budgetMax !== null;
    if (hasBudget && !hasVerifiedPrice(p)) return false;
    if (budgetMin !== null && (p.startingPriceINR as number) < budgetMin) return false;
    if (budgetMax !== null && (p.startingPriceINR as number) > budgetMax) return false;
    if (state.brands.length && !state.brands.includes(p.brandId)) return false;
    if (state.status !== "all" && p.status !== state.status) return false;
    if (state.ratedOnly && !p.verifiedRating) return false;
    for (const def of activeDefs) {
      if (!matchesDefinition(p, def, state.values[def.key])) return false;
    }
    return true;
  });
}

export function sortProducts(products: Product[], sort: SortValue): Product[] {
  const list = [...products];
  switch (sort) {
    // Unpriced products always sort last, whichever direction is chosen.
    case "price-asc":
      return list.sort((a, b) => comparePrice(a, b, "asc"));
    case "price-desc":
      return list.sort((a, b) => comparePrice(a, b, "desc"));
    case "newest":
      return list.sort((a, b) => b.launchedOn.localeCompare(a.launchedOn));
    case "rating":
      return list.sort((a, b) => {
        const ra = a.verifiedRating?.score ?? -1;
        const rb = b.verifiedRating?.score ?? -1;
        if (ra !== rb) return rb - ra;
        return compareRank(a, b);
      });
    case "popularity":
    default:
      return list.sort((a, b) => compareRank(a, b));
  }
}

/** Orders by price; products without a verified price always come last. */
export function comparePrice(a: Product, b: Product, direction: "asc" | "desc"): number {
  const pa = a.startingPriceINR;
  const pb = b.startingPriceINR;
  if (pa === null && pb === null) return 0;
  if (pa === null) return 1;
  if (pb === null) return -1;
  return direction === "asc" ? pa - pb : pb - pa;
}

/** Orders by editorial rank; unranked products come last. */
function compareRank(a: Product, b: Product): number {
  const ra = a.popularityRank;
  const rb = b.popularityRank;
  if (ra === null && rb === null) return 0;
  if (ra === null) return 1;
  if (rb === null) return -1;
  return ra - rb;
}

export function activeFilterChips(state: FilterState, defs: FilterDefinition[]): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  if (state.budgetMin !== null || state.budgetMax !== null) {
    const min = state.budgetMin ?? 0;
    const max = state.budgetMax;
    chips.push({
      key: "budget",
      label: max === null ? `Budget ₹${min.toLocaleString("en-IN")}+` : `Budget ₹${min.toLocaleString("en-IN")} – ₹${max.toLocaleString("en-IN")}`,
    });
  }
  for (const b of state.brands) chips.push({ key: `brand:${b}`, label: getBrandName(b) });
  if (state.status !== "all") chips.push({ key: "status", label: state.status === "current" ? "Current models" : "Discontinued" });
  if (state.ratedOnly) chips.push({ key: "rated", label: "Verified rating only" });
  for (const def of defs) {
    const v = state.values[def.key];
    if (v === undefined || v === "") continue;
    let text = v;
    if (def.type === "boolean") text = def.label;
    else if (def.type === "range") {
      const opt = def.options?.find((o) => String(o.value) === v);
      text = `${def.label}: ${opt?.label ?? v}`;
    } else {
      const opt = def.options?.find((o) => String(o.value) === v);
      text = `${def.label}: ${opt?.label ?? v}`;
    }
    chips.push({ key: `def:${def.key}`, label: def.type === "boolean" ? def.label : text });
  }
  return chips;
}

export function removeChip(state: FilterState, key: string): FilterState {
  if (key === "budget") return { ...state, budgetMin: null, budgetMax: null };
  if (key === "status") return { ...state, status: "all" };
  if (key === "rated") return { ...state, ratedOnly: false };
  if (key.startsWith("brand:")) {
    const id = key.slice(6);
    return { ...state, brands: state.brands.filter((b) => b !== id) };
  }
  if (key.startsWith("def:")) {
    const values = { ...state.values };
    delete values[key.slice(4)];
    return { ...state, values };
  }
  return state;
}
