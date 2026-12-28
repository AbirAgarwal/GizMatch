"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SMARTPHONE_SPEC_FIELDS, type SpecFieldDefinition } from "@/lib/smartphone-specs";

const button = "rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-60";
const input = "rounded-lg border border-line bg-page px-2 py-2 text-sm";

/**
 * Smartphone specifications, grouped into sections. An empty field is saved as unknown (no stored value), and the
 * form says so, so an unknown is never shown as a zero or a guess.
 */
export function SmartphoneSpecForm({ productId, values }: { productId: string; values: Record<string, number | string | boolean> }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const groups = [...new Set(SMARTPHONE_SPEC_FIELDS.map((f) => f.group))];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: Record<string, string | boolean> = {};
    for (const field of SMARTPHONE_SPEC_FIELDS) {
      const raw = String(form.get(field.key) ?? "");
      if (field.kind === "boolean") {
        if (raw === "yes") body[field.key] = true;
        else if (raw === "no") body[field.key] = false;
      } else if (raw.trim() !== "") {
        body[field.key] = raw.trim();
      }
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/catalogue/${productId}/specs`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setMessage(response.ok ? "Specifications saved. Empty fields are recorded as unknown." : data.error ?? "Could not save.");
      if (response.ok) router.refresh();
    } catch {
      setMessage("Could not reach the server. Nothing was saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6" aria-label="Smartphone specifications">
      <p className="text-sm text-muted">
        Leave a field empty when it is not known. Empty means unknown: nothing is stored and nothing is guessed.
      </p>
      {groups.map((group) => (
        <fieldset key={group} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
          <legend className="px-1 text-sm font-bold">{group}</legend>
          {SMARTPHONE_SPEC_FIELDS.filter((f) => f.group === group).map((field) => (
            <SpecInput key={field.key} field={field} value={values[field.key]} />
          ))}
        </fieldset>
      ))}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={button}>{busy ? "Saving…" : "Save specifications"}</button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>
    </form>
  );
}

function SpecInput({ field, value }: { field: SpecFieldDefinition; value: number | string | boolean | undefined }) {
  const id = `spec-${field.key}`;
  const label = (
    <label htmlFor={id} className="grid gap-1 text-xs font-semibold">
      {field.label}
      <span className="font-normal text-muted">{value === undefined ? "Unknown" : "Recorded"}</span>
    </label>
  );
  if (field.kind === "boolean") {
    const current = value === undefined ? "" : value ? "yes" : "no";
    return (
      <div>{label}
        <select id={id} name={field.key} defaultValue={current} className={input}>
          <option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option>
        </select>
      </div>
    );
  }
  if (field.options) {
    return (
      <div>{label}
        <select id={id} name={field.key} defaultValue={value === undefined ? "" : String(value)} className={input}>
          <option value="">Unknown</option>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }
  return (
    <div>{label}
      <input
        id={id}
        name={field.key}
        type={field.kind === "number" ? "number" : "text"}
        step={field.kind === "number" ? "any" : undefined}
        min={field.min}
        max={field.max}
        defaultValue={value === undefined ? "" : String(value)}
        placeholder="Unknown"
        className={input}
      />
    </div>
  );
}
