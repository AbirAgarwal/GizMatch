"use client";

import { useState } from "react";
import { ACCEPTED_LICENCES } from "@/lib/repo-images";
import { validateImageUrl } from "@/lib/image-proposals";

export interface GalleryImage {
  file: string;
  alt: string;
  creator: string;
  license: string;
  attribution: string;
  sourceUrl: string;
}

export interface ReviewEntry {
  proposalId: string;
  status: "pending" | "rejected";
  summary: string;
  recordedOn: string;
}

interface Props {
  catalogueId: string;
  productId: string;
  images: GalleryImage[];
  reviews: ReviewEntry[];
}

const LICENCE_NAMES = Object.keys(ACCEPTED_LICENCES);

/** Posts a change and downloads the returned proposal file. Nothing is written on the server. */
async function submit(catalogueId: string, body: Record<string, unknown>): Promise<{ ok: true; file: string } | { ok: false; error: string }> {
  const res = await fetch(`/api/admin/catalogue/${catalogueId}/image-proposals`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: j.error ?? "The proposal was refused." };
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "image-proposal.json";
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, file: name };
}

export function ImageManager({ catalogueId, productId, images, reviews }: Props) {
  const [imageUrl, setImageUrl] = useState("");
  const [creator, setCreator] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [license, setLicense] = useState(LICENCE_NAMES[0]);
  const [attribution, setAttribution] = useState("");
  const [alt, setAlt] = useState("");
  const [verifiedOn, setVerifiedOn] = useState(new Date().toISOString().slice(0, 10));
  const [evidenceNote, setEvidenceNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const urlCheck = imageUrl ? validateImageUrl(imageUrl) : null;
  const note = (text: string) => setMessage(text);

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const r = await submit(catalogueId, body);
    setBusy(false);
    note(r.ok ? `${done} Downloaded ${r.file}. Apply it with scripts/catalog/images/apply-proposals.ts, then review the pull request.` : r.error);
  }

  return (
    <div className="grid gap-8">
      <p className="text-sm text-muted">
        Changes are proposals. Nothing is written to the site from here. Each proposal downloads as a file that a
        developer applies locally, and the result goes through a pull request for review. Existing images stay live until
        that pull request is merged.
      </p>

      <section aria-labelledby="gallery-heading">
        <h3 id="gallery-heading" className="font-semibold">Gallery (first image is primary)</h3>
        {images.length === 0 && <p className="mt-2 text-sm text-muted">No approved images are in the repository for this product.</p>}
        <ol className="mt-3 grid gap-3">
          {images.map((img, i) => (
            <li key={img.file} className="flex flex-wrap items-start gap-4 rounded-lg border border-border p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/catalogue-images/${img.file}`} alt={img.alt} className="h-20 w-20 rounded object-cover" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{i === 0 ? "Primary · " : ""}{img.file}</p>
                <p className="text-muted">{img.attribution}</p>
                <p className="text-muted">Licence: {img.license} · Source: <a href={img.sourceUrl} className="underline" target="_blank" rel="noopener noreferrer">page</a></p>
                <p className="mt-1 text-xs font-semibold text-success">Approved (in repository)</p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                <button type="button" disabled={busy || i === 0} className="rounded border px-2 py-1 disabled:opacity-40"
                  onClick={() => {
                    const order = images.map((x) => x.file);
                    [order[i - 1], order[i]] = [order[i], order[i - 1]];
                    void run({ kind: "reorder", files: order }, "Reorder proposal ready.");
                  }}>Move up</button>
                <button type="button" disabled={busy || i === images.length - 1} className="rounded border px-2 py-1 disabled:opacity-40"
                  onClick={() => {
                    const order = images.map((x) => x.file);
                    [order[i + 1], order[i]] = [order[i], order[i + 1]];
                    void run({ kind: "reorder", files: order }, "Reorder proposal ready.");
                  }}>Move down</button>
                <button type="button" disabled={busy || i === 0} className="rounded border px-2 py-1 disabled:opacity-40"
                  onClick={() => {
                    const order = [img.file, ...images.map((x) => x.file).filter((f) => f !== img.file)];
                    void run({ kind: "reorder", files: order }, "Primary proposal ready.");
                  }}>Make primary</button>
                <button type="button" disabled={busy} className="rounded border border-red-300 px-2 py-1 text-red-700"
                  onClick={() => {
                    const reason = window.prompt("Why is this image being removed? (at least 5 characters)") ?? "";
                    if (reason.trim().length < 5) return note("A reason of at least 5 characters is needed to remove an image.");
                    void run({ kind: "remove", file: img.file, reason }, "Removal proposal ready.");
                  }}>Remove</button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="add-image-heading">
        <h3 id="add-image-heading" className="font-semibold">Propose an image</h3>
        <p className="mt-1 text-sm text-muted">Only JPEG, PNG or WebP files from Wikimedia Commons, under CC0, public domain or CC BY 2.0, 3.0 or 4.0. Share-alike, non-commercial and no-derivatives licences are refused.</p>
        <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); void run({ kind: "add", imageUrl, creator, sourceUrl, license, licenseUrl: ACCEPTED_LICENCES[license], attribution, alt, verifiedOn, evidenceNote }, "Image proposal ready."); }}>
          <label className="grid gap-1 text-sm">Image address (upload.wikimedia.org)
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="rounded border px-2 py-1" required maxLength={500} />
          </label>
          {urlCheck && !urlCheck.ok && <p className="text-sm text-red-700">{urlCheck.error}</p>}
          {urlCheck?.ok && (
            <div className="flex items-center gap-3">
              {/* Preview only: the browser loads the file without a referrer. The file is not saved until the proposal is applied. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="Preview of the proposed image" referrerPolicy="no-referrer" className="max-h-40 rounded border" />
              <p className="text-sm text-muted">Preview only. Check the licence on the source page before proposing.</p>
            </div>
          )}
          <label className="grid gap-1 text-sm">Creator (as credited on the source page)
            <input value={creator} onChange={(e) => setCreator(e.target.value)} className="rounded border px-2 py-1" required maxLength={120} />
          </label>
          <label className="grid gap-1 text-sm">Source page (commons.wikimedia.org file page, where the licence is shown)
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className="rounded border px-2 py-1" required maxLength={500} />
          </label>
          <label className="grid gap-1 text-sm">Licence
            <select value={license} onChange={(e) => setLicense(e.target.value)} className="rounded border px-2 py-1">
              {LICENCE_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <p className="text-sm text-muted">Licence URL: {ACCEPTED_LICENCES[license]}</p>
          <label className="grid gap-1 text-sm">Attribution text
            <input value={attribution} onChange={(e) => setAttribution(e.target.value)} className="rounded border px-2 py-1" required maxLength={300} />
          </label>
          <label className="grid gap-1 text-sm">Alt text
            <input value={alt} onChange={(e) => setAlt(e.target.value)} className="rounded border px-2 py-1" required maxLength={160} />
          </label>
          <label className="grid gap-1 text-sm">Date the licence was checked
            <input type="date" value={verifiedOn} onChange={(e) => setVerifiedOn(e.target.value)} className="rounded border px-2 py-1" required />
          </label>
          <label className="grid gap-1 text-sm">How the licence was checked
            <input value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} className="rounded border px-2 py-1" required maxLength={300} />
          </label>
          <button type="submit" disabled={busy || !urlCheck?.ok} className="w-fit rounded bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            Export image proposal
          </button>
        </form>
      </section>

      {reviews.length > 0 && (
        <section aria-labelledby="review-heading">
          <h3 id="review-heading" className="font-semibold">Proposal states</h3>
          <ul className="mt-2 grid gap-2 text-sm">
            {reviews.map((r) => (
              <li key={r.proposalId}>
                <span className="font-semibold">{r.status === "pending" ? "Pending review" : "Rejected"}</span> · {r.summary} · {r.recordedOn}
              </li>
            ))}
          </ul>
        </section>
      )}

      {message && <p role="status" className="text-sm font-semibold">{message}</p>}
      <p className="text-xs text-muted">Product id: {productId}</p>
    </div>
  );
}
