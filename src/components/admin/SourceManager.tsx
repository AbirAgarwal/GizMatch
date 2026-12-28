"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PROVENANCE_LABELS, SOURCE_TYPE_LABELS, SOURCE_TYPES, type Provenance, type SourceType } from "@/lib/source-management";

export interface SourceRow {
  position: number;
  url: string;
  title: string;
  sourceType: string | null;
  checkedOn: string;
  fields: string[];
  notes: string | null;
  removedAt: string | null;
}

const button = "rounded-lg bg-accent px-3 py-1.5 text-sm font-bold text-white disabled:opacity-60";
const ghost = "rounded-lg border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-60";
const danger = "rounded-lg border border-red-600 px-3 py-1.5 text-sm font-bold text-red-700 disabled:opacity-60";
const input = "rounded-lg border border-line bg-page px-2 py-2 text-sm";

const PROVENANCE_STYLE: Record<Provenance, string> = {
  verified: "bg-emerald-100 text-emerald-900",
  "single-source": "bg-amber-100 text-amber-900",
  unsupported: "bg-red-100 text-red-900",
};

async function call(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    return response.ok ? { ok: true } : { ok: false, error: data.error ?? "Could not save." };
  } catch {
    return { ok: false, error: "Could not reach the server. Nothing was saved." };
  }
}

export function SourceManager({
  productId,
  fields,
  sources,
  provenance,
  summary,
}: {
  productId: string;
  fields: { key: string; label: string }[];
  sources: SourceRow[];
  provenance: Record<string, Provenance>;
  summary: string;
}) {
  const active = sources.filter((s) => !s.removedAt);
  const removed = sources.filter((s) => s.removedAt);
  const unsupported = fields.filter((f) => provenance[f.key] === "unsupported");

  return (
    <div className="grid gap-6">
      <div className="rounded-xl border border-line p-4">
        <p className="text-sm font-semibold">{summary}</p>
        {unsupported.length > 0 && (
          <p className="mt-1 text-sm text-muted">
            No source supports: {unsupported.map((f) => f.label).join(", ")}. These are shown as unknown, not as verified.
          </p>
        )}
        <ul className="mt-3 flex flex-wrap gap-2 text-xs">
          {fields.map((f) => (
            <li key={f.key} className={`rounded-full px-2 py-1 ${PROVENANCE_STYLE[provenance[f.key] ?? "unsupported"]}`}>
              {f.label}: {PROVENANCE_LABELS[provenance[f.key] ?? "unsupported"]}
            </li>
          ))}
        </ul>
      </div>

      {active.length === 0 && <p className="text-sm text-muted">No sources yet. A product needs at least one source before its fields can be shown as supported.</p>}
      <ul className="grid gap-3">
        {active.map((s) => (
          <SourceItem key={s.position} productId={productId} source={s} fields={fields} />
        ))}
      </ul>

      <AddSourceForm productId={productId} fields={fields} />

      {removed.length > 0 && (
        <details className="rounded-xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">Removed sources ({removed.length}), kept for history</summary>
          <ul className="mt-3 grid gap-2 text-sm">
            {removed.map((s) => (
              <li key={s.position}>{s.title} <span className="text-muted">· removed {s.removedAt?.slice(0, 10)}</span></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function SourceItem({ productId, source, fields }: { productId: string; source: SourceRow; fields: { key: string; label: string }[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const typeLabel = source.sourceType && (SOURCE_TYPES as readonly string[]).includes(source.sourceType)
    ? SOURCE_TYPE_LABELS[source.sourceType as SourceType]
    : "Type not classified";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = await call(`/api/admin/catalogue/${productId}/sources/${source.position}`, "PATCH", {
      fields: form.getAll("fields").map(String),
      checkedOn: String(form.get("checkedOn") ?? ""),
      notes: String(form.get("notes") ?? ""),
    });
    setBusy(false);
    if (result.ok) {
      setEditing(false);
      router.refresh();
    } else setMessage(result.error ?? "Could not save.");
  }

  async function remove() {
    setBusy(true);
    const result = await call(`/api/admin/catalogue/${productId}/sources/${source.position}`, "DELETE");
    setBusy(false);
    if (result.ok) router.refresh();
    else setMessage(result.error ?? "Could not remove.");
  }

  return (
    <li className="grid gap-2 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-semibold">{source.title}</p>
          <p className="text-xs text-muted">{typeLabel} · checked {source.checkedOn}</p>
          <a href={source.url} rel="noopener noreferrer" target="_blank" className="text-xs underline break-all">{source.url}</a>
        </div>
        <div className="flex gap-2">
          <button type="button" className={ghost} onClick={() => setEditing((v) => !v)} disabled={busy}>{editing ? "Close" : "Edit fields"}</button>
          <button type="button" className={danger} onClick={remove} disabled={busy}>Remove</button>
        </div>
      </div>
      <p className="text-sm">Supports: {source.fields.length === 0 ? "the whole record" : source.fields.map((k) => fields.find((f) => f.key === k)?.label ?? k).join(", ")}</p>
      {source.notes && <p className="text-sm text-muted">Note: {source.notes}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {editing && (
        <form onSubmit={save} className="grid gap-3 rounded-lg bg-surface-2 p-3" aria-label={`Edit ${source.title}`}>
          <fieldset className="grid gap-1 sm:grid-cols-2">
            <legend className="text-xs font-semibold">Fields this source supports</legend>
            {fields.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="fields" value={f.key} defaultChecked={source.fields.includes(f.key)} /> {f.label}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1 text-xs font-semibold">Date checked
            <input type="date" name="checkedOn" required defaultValue={source.checkedOn} className={input} />
          </label>
          <label className="grid gap-1 text-xs font-semibold">Note (internal only)
            <textarea name="notes" maxLength={500} rows={2} defaultValue={source.notes ?? ""} className={input} />
          </label>
          <div><button type="submit" className={button} disabled={busy}>{busy ? "Saving…" : "Save changes"}</button></div>
        </form>
      )}
    </li>
  );
}

function AddSourceForm({ productId, fields }: { productId: string; fields: { key: string; label: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    const result = await call(`/api/admin/catalogue/${productId}/sources`, "POST", {
      url: String(form.get("url") ?? ""),
      title: String(form.get("title") ?? ""),
      sourceType: String(form.get("sourceType") ?? ""),
      fields: form.getAll("fields").map(String),
      checkedOn: String(form.get("checkedOn") ?? ""),
      notes: String(form.get("notes") ?? ""),
    });
    setBusy(false);
    if (result.ok) {
      event.currentTarget.reset();
      setMessage("Source added.");
      router.refresh();
    } else setMessage(result.error ?? "Could not add the source.");
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2" aria-label="Add a source">
      <h3 className="text-sm font-bold sm:col-span-2">Add a source</h3>
      <label className="grid gap-1 text-xs font-semibold sm:col-span-2">Link (https)
        <input name="url" type="url" required maxLength={2000} className={input} placeholder="https://" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">Source name
        <input name="title" required minLength={3} maxLength={160} className={input} />
      </label>
      <label className="grid gap-1 text-xs font-semibold">Source type
        <select name="sourceType" required defaultValue="" className={input}>
          <option value="" disabled>Choose a type</option>
          {SOURCE_TYPES.map((t) => <option key={t} value={t}>{SOURCE_TYPE_LABELS[t]}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-semibold">Date checked
        <input name="checkedOn" type="date" required className={input} />
      </label>
      <label className="grid gap-1 text-xs font-semibold">Note (internal only)
        <input name="notes" maxLength={500} className={input} />
      </label>
      <fieldset className="grid gap-1 sm:col-span-2 sm:grid-cols-3">
        <legend className="text-xs font-semibold">Fields this source supports (choose at least one)</legend>
        {fields.map((f) => (
          <label key={f.key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="fields" value={f.key} /> {f.label}
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={button}>{busy ? "Adding…" : "Add source"}</button>
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>
    </form>
  );
}
