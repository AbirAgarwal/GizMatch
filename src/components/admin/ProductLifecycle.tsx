"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const button = "rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-60";
const danger = "rounded-lg border border-red-600 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-60";
const input = "rounded-lg border border-line bg-page px-2 py-2 text-sm";

/** Creates an unpublished copy of this product to use as a template. Links and prices are not copied. */
export function DuplicateProductForm({ productId, productName }: { productId: string; productName: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/catalogue/${productId}/duplicate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ slug: String(form.get("slug") ?? ""), name: String(form.get("name") ?? ""), model: String(form.get("model") ?? "") }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; id?: string };
      if (response.ok && data.id) {
        router.push(`/admin/catalogue/${data.id}`);
        return;
      }
      setMessage(data.error ?? "Could not copy the product.");
    } catch {
      setMessage("Could not reach the server. Nothing was copied.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" aria-label="Duplicate product">
      <p className="text-sm text-muted sm:col-span-3">
        Creates an unpublished draft of {productName} with its specifications and variants. Retailer links and prices are not copied.
      </p>
      <label className="grid gap-1 text-xs font-semibold">New name
        <input name="name" required minLength={2} maxLength={120} defaultValue={`${productName} (copy)`} className={input} />
      </label>
      <label className="grid gap-1 text-xs font-semibold">Its own model number
        <input name="model" required maxLength={120} placeholder="Model number of the new product" className={input} />
      </label>
      <label className="grid gap-1 text-xs font-semibold">New URL slug
        <input name="slug" required pattern="[a-z0-9][a-z0-9-]{2,79}" className={input} />
      </label>
      <div className="flex items-end">
        <button type="submit" disabled={busy} className={button}>{busy ? "Copying…" : "Create draft copy"}</button>
      </div>
      {message && <p role="status" className="text-sm sm:col-span-3">{message}</p>}
    </form>
  );
}

/** Archives a product after a confirmation. Archived products leave the public catalogue; nothing is deleted. */
export function ArchiveProductControl({ productId, productName, product }: {
  productId: string;
  productName: string;
  product: { name: string; model: string; overview: string; status: string; launchedOn: string; announcedOn: string | null; releaseRegion: string | null };
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function archive() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/catalogue/${productId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ...product, publicationStatus: "archived" }),
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      setMessage(data.error ?? "Could not archive.");
    } catch {
      setMessage("Could not reach the server. Nothing was archived.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!confirming) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setConfirming(true)} className={danger}>Archive product</button>
        <Link href="/admin/catalogue" className="text-sm font-semibold text-accent hover:underline">Back to the catalogue</Link>
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>
    );
  }
  return (
    <div role="alertdialog" aria-label="Confirm archive" className="grid gap-3 rounded-xl border border-red-600 p-4">
      <p className="text-sm">
        Archive <strong>{productName}</strong>? It will leave the public catalogue. Its data is kept, and it can be restored by changing its publication status back.
      </p>
      <div className="flex gap-3">
        <button type="button" onClick={archive} disabled={busy} className={danger}>{busy ? "Archiving…" : "Yes, archive"}</button>
        <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
      </div>
    </div>
  );
}
