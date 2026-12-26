"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FEEDBACK_STATUSES } from "@/server/feedback-store";

export interface FeedbackCardData {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  category: string;
  message: string;
  status: string;
  adminNotes: string;
  submittedAt: string; // already formatted for India Standard Time
}

export function FeedbackCard({ item }: { item: FeedbackCardData }) {
  const router = useRouter();
  const [status, setStatus] = useState(item.status);
  const [notes, setNotes] = useState(item.adminNotes);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/feedback/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status, adminNotes: notes }),
      });
      if (response.ok) {
        setMessage("Saved.");
        router.refresh();
      } else {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage(data.error ?? "Could not save. Try again.");
      }
    } catch {
      setMessage("Network problem. Nothing was saved.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Permanently delete this feedback from ${item.fullName}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/feedback/${item.id}`, { method: "DELETE", credentials: "same-origin" });
      if (response.ok) {
        setGone(true);
        router.refresh();
      } else {
        setMessage("Could not delete. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (gone) return <p role="status" className="rounded-2xl border border-line p-4 text-sm text-muted">Feedback deleted.</p>;

  return (
    <article className="grid gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-labelledby={`fb-${item.id}`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id={`fb-${item.id}`} className="text-base font-bold">{item.fullName}</h3>
          <p className="text-sm text-muted">
            <a href={`tel:${item.phone}`} className="font-medium text-ink underline">{item.phone}</a>
            {item.email && (
              <>
                {" · "}
                <a href={`mailto:${item.email}`} className="underline">{item.email}</a>
              </>
            )}
          </p>
        </div>
        <div className="text-right text-xs text-muted">
          <p>{item.submittedAt}</p>
          <p className="font-semibold text-ink">{item.category}</p>
        </div>
      </header>

      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{item.message}</p>

      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div className="grid gap-1.5">
          <label htmlFor={`status-${item.id}`} className="text-xs font-semibold">Status</label>
          <select
            id={`status-${item.id}`}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-line bg-page px-2 py-2 text-sm"
          >
            {FEEDBACK_STATUSES.map((s) => (
              <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`notes-${item.id}`} className="text-xs font-semibold">Internal notes (never shown publicly)</label>
          <textarea
            id={`notes-${item.id}`}
            rows={2}
            maxLength={5000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="rounded-lg border border-line bg-page px-2 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="rounded-full bg-electric px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          Save changes
        </button>
        <button type="button" onClick={remove} disabled={busy} className="rounded-full border border-red-400 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60 dark:text-red-300">
          Delete
        </button>
        <p role="status" className="text-sm text-muted">{message}</p>
      </div>
    </article>
  );
}
