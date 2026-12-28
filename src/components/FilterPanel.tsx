"use client";

import type { FilterDefinition } from "@/types";
import type { FilterState } from "@/lib/filters";
import { getBrands } from "@/lib/data";

const MIN_BUDGETS = [0, 10000, 20000, 30000, 50000, 75000, 100000, 150000, 200000];
const MAX_BUDGETS = [10000, 20000, 30000, 50000, 75000, 100000, 150000, 200000, 300000];

interface Props {
  state: FilterState;
  onChange: (next: FilterState) => void;
  definitions: FilterDefinition[];
  brandIds: string[];
  /** False when no product has a verified price. The budget control is then hidden. */
  budgetAvailable: boolean;
}

export function FilterControls({ state, onChange, definitions, brandIds, budgetAvailable }: Props) {
  const brands = getBrands().filter((b) => brandIds.includes(b.id));
  const setValue = (key: string, value: string) => {
    const values = { ...state.values };
    if (value === "") delete values[key];
    else values[key] = value;
    onChange({ ...state, values });
  };

  const fieldId = (k: string) => `filter-${k}`;
  const selectClass = "mt-1 min-h-10 w-full rounded-lg border border-line bg-page px-3 text-sm";

  return (
    <div className="grid gap-6">
      {budgetAvailable && (
      <fieldset className="grid gap-3">
        <legend className="text-sm font-semibold">Budget</legend>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="filter-budget-min" className="text-xs text-muted">Minimum</label>
            <select
              id="filter-budget-min"
              className={selectClass}
              value={state.budgetMin ?? ""}
              onChange={(e) => onChange({ ...state, budgetMin: e.target.value === "" ? null : Number(e.target.value) })}
            >
              <option value="">Any</option>
              {MIN_BUDGETS.filter((v) => v > 0).map((v) => (
                <option key={v} value={v}>₹{v.toLocaleString("en-IN")}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-budget-max" className="text-xs text-muted">Maximum</label>
            <select
              id="filter-budget-max"
              className={selectClass}
              value={state.budgetMax ?? ""}
              onChange={(e) => onChange({ ...state, budgetMax: e.target.value === "" ? null : Number(e.target.value) })}
            >
              <option value="">No limit</option>
              {MAX_BUDGETS.map((v) => (
                <option key={v} value={v}>₹{v.toLocaleString("en-IN")}</option>
              ))}
            </select>
          </div>
        </div>
      </fieldset>
      )}

      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">Brand</legend>
        <div className="grid max-h-56 gap-1.5 overflow-auto pr-1">
          {brands.map((b) => {
            const checked = state.brands.includes(b.id);
            return (
              <label key={b.id} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      ...state,
                      brands: checked ? state.brands.filter((x) => x !== b.id) : [...state.brands, b.id],
                    })
                  }
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>{b.name}</span>
                {b.origin === "Indian" && <span className="rounded bg-mint/15 px-1.5 text-[10px] font-semibold text-success">Indian brand</span>}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-3">
        <div>
          <label htmlFor="filter-status" className="text-sm font-semibold">Availability status</label>
          <select
            id="filter-status"
            className={selectClass}
            value={state.status}
            onChange={(e) => onChange({ ...state, status: e.target.value as FilterState["status"] })}
          >
            <option value="all">All models</option>
            <option value="current">Current models</option>
            <option value="discontinued">Discontinued</option>
          </select>
        </div>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={state.ratedOnly}
            onChange={(e) => onChange({ ...state, ratedOnly: e.target.checked })}
            className="h-4 w-4 accent-[#2563EB]"
          />
          <span>Verified rating only</span>
        </label>
      </div>

      {definitions.map((def) => {
        const value = state.values[def.key] ?? "";
        if (def.type === "boolean") {
          return (
            <label key={def.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value === "yes"}
                onChange={(e) => setValue(def.key, e.target.checked ? "yes" : "")}
                className="h-4 w-4 accent-[#2563EB]"
              />
              <span>{def.label}</span>
            </label>
          );
        }
        return (
          <div key={def.key}>
            <label htmlFor={fieldId(def.key)} className="text-sm font-semibold">{def.label}</label>
            <select id={fieldId(def.key)} className={selectClass} value={value} onChange={(e) => setValue(def.key, e.target.value)}>
              <option value="">{def.type === "range" ? "Any" : "All"}</option>
              {(def.options ?? []).map((o) => (
                <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}
