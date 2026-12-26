"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

const PRODUCT_STATUSES = ["current", "discontinued", "unknown"] as const;
const PUBLICATION = ["draft", "published", "archived"] as const;
const LINK_STATES = ["unverified", "broken", "removed"] as const;

type Result = { ok: boolean; error?: string; id?: string };

/** Sends a JSON request and returns the server's message. Never throws. */
async function send(url: string, method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<Result> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const json = (await response.json().catch(() => ({}))) as Result;
    return { ok: response.ok && json.ok !== false, error: json.error ?? (response.ok ? undefined : "Could not save the change."), id: json.id };
  } catch {
    return { ok: false, error: "The connection failed. Nothing was saved." };
  }
}

function formBody(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  new FormData(form).forEach((value, key) => {
    out[key] = typeof value === "string" ? value : "";
  });
  return out;
}

function Field({ label, name, defaultValue, type = "text", required, placeholder, disabled }: {
  label: string; name: string; defaultValue?: string | number | null; type?: string; required?: boolean; placeholder?: string; disabled?: boolean;
}) {
  const id = `${name}-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs font-semibold">{label}{required ? " *" : ""}</label>
      <input id={id} name={name} type={type} required={required} placeholder={placeholder} disabled={disabled}
        defaultValue={defaultValue ?? ""} className="rounded-lg border border-line bg-page px-2 py-2 text-sm disabled:opacity-60" />
    </div>
  );
}

function Select({ label, name, options, defaultValue, required }: {
  label: string; name: string; options: readonly string[] | { value: string; label: string }[]; defaultValue?: string | null; required?: boolean;
}) {
  const id = `${name}-${label.replace(/\W+/g, "-")}`;
  const items = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs font-semibold">{label}</label>
      <select id={id} name={name} required={required} defaultValue={defaultValue ?? ""} className="rounded-lg border border-line bg-page px-2 py-2 text-sm">
        {!required && <option value="">None</option>}
        {items.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function Message({ text }: { text: string }) {
  if (!text) return null;
  return <p role="status" className="text-sm text-muted">{text}</p>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

const button = "rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const ghost = "rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50";

/** Creates a product. Requires a source, so no product is added without a named origin. */
export function NewProductForm({ brands, categories }: { brands: { id: string; name: string }[]; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = await send("/api/admin/catalogue", "POST", { action: "product", ...formBody(event.currentTarget) });
    setBusy(false);
    if (result.ok && result.id) router.push(`/admin/catalogue/${result.id}`);
    else setMessage(result.error ?? "Could not create the product.");
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" aria-label="New product">
      <Field label="Name" name="name" required />
      <Field label="Model" name="model" required />
      <Field label="Slug (lower-case, hyphens)" name="slug" required placeholder="brand-model-name" />
      <Select label="Brand" name="brandId" required options={brands.map((b) => ({ value: b.id, label: b.name }))} />
      <Select label="Category" name="categoryId" required options={categories.map((c) => ({ value: c.id, label: c.name }))} />
      <Select label="Status" name="status" required options={PRODUCT_STATUSES} defaultValue="current" />
      <Select label="Publication" name="publicationStatus" required options={PUBLICATION} defaultValue="draft" />
      <Field label="Launch date" name="launchedOn" type="date" required />
      <Field label="Announced" name="announcedOn" type="date" />
      <Field label="Release region" name="releaseRegion" placeholder="India" />
      <Field label="Source name" name="sourceName" required placeholder="Manufacturer product page" />
      <Field label="Source link (https)" name="sourceUrl" required type="url" />
      <div className="grid gap-1 sm:col-span-2">
        <label htmlFor="new-overview" className="text-xs font-semibold">Overview *</label>
        <textarea id="new-overview" name="overview" required rows={3} className="rounded-lg border border-line bg-page px-2 py-2 text-sm" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={button}>{busy ? "Creating…" : "Create product"}</button>
        <Message text={message} />
      </div>
    </form>
  );
}

/** Saves a retailer's name and homepage. Retailer identifiers are lower-case and cannot be renamed later. */
export function RetailerForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await send("/api/admin/catalogue", "POST", { action: "retailer", ...formBody(event.currentTarget) });
    setMessage(result.ok ? "Retailer saved." : result.error ?? "Could not save the retailer.");
    if (result.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-label="Save retailer">
      <Field label="Identifier" name="id" required placeholder="retailer-name" />
      <Field label="Name" name="name" required />
      <Field label="Homepage (https)" name="homepage" type="url" required />
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" className={button}>Save retailer</button>
        <Message text={message} />
      </div>
    </form>
  );
}

/** Edits a product's descriptive fields and publication status. */
export function ProductEditForm({ productId, product }: {
  productId: string;
  product: { name: string; model: string; overview: string; status: string; launchedOn: string; announcedOn: string | null; releaseRegion: string | null; publicationStatus: string };
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await send(`/api/admin/catalogue/${productId}`, "PATCH", formBody(event.currentTarget));
    setBusy(false);
    setMessage(result.ok ? "Product saved." : result.error ?? "Could not save.");
    if (result.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" aria-label="Edit product">
      <Field label="Name" name="name" required defaultValue={product.name} />
      <Field label="Model" name="model" required defaultValue={product.model} />
      <Select label="Status" name="status" required options={PRODUCT_STATUSES} defaultValue={product.status} />
      <Select label="Publication" name="publicationStatus" required options={PUBLICATION} defaultValue={product.publicationStatus} />
      <Field label="Launch date" name="launchedOn" type="date" required defaultValue={product.launchedOn} />
      <Field label="Announced" name="announcedOn" type="date" defaultValue={product.announcedOn} />
      <Field label="Release region" name="releaseRegion" defaultValue={product.releaseRegion} />
      <div className="grid gap-1 sm:col-span-2">
        <label htmlFor="edit-overview" className="text-xs font-semibold">Overview *</label>
        <textarea id="edit-overview" name="overview" required rows={3} defaultValue={product.overview} className="rounded-lg border border-line bg-page px-2 py-2 text-sm" />
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy} className={button}>{busy ? "Saving…" : "Save product"}</button>
        <Message text={message} />
      </div>
    </form>
  );
}

export interface VariantValues {
  id?: string;
  label: string;
  ramGb: number | null;
  storageGb: number | null;
  colour: string | null;
  processor: string | null;
  gpu: string | null;
  connectivity: string | null;
  caseSizeMm: number | null;
  marketCode: string | null;
  retiredAt: string | null;
  isVerified: boolean;
  statusText: string;
}

/** Adds an exact variant, or edits and retires an existing one. A verified variant can only be changed by a curator. */
export function VariantForm({ productId, variant }: { productId: string; variant?: VariantValues }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const locked = variant?.isVerified === true;
  const retired = Boolean(variant?.retiredAt);
  const url = variant ? `/api/admin/catalogue/${productId}/variants/${variant.id}` : `/api/admin/catalogue/${productId}/variants`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await send(url, variant ? "PATCH" : "POST", formBody(event.currentTarget));
    setMessage(result.ok ? (variant ? "Variant saved." : "Variant added.") : result.error ?? "Could not save.");
    if (result.ok) router.refresh();
  }
  async function retire() {
    if (!window.confirm("Retire this variant? It stays in the history and takes no new links or prices.")) return;
    const result = await send(url, "PATCH", { action: "retire" });
    setMessage(result.ok ? "Variant retired." : result.error ?? "Could not retire.");
    if (result.ok) router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-label={variant ? `Edit variant ${variant.label}` : "Add variant"}>
      <Field label="Label" name="label" required defaultValue={variant?.label} disabled={locked || retired} />
      <Field label="RAM (GB)" name="ramGb" type="number" defaultValue={variant?.ramGb} disabled={locked || retired} />
      <Field label="Storage (GB)" name="storageGb" type="number" defaultValue={variant?.storageGb} disabled={locked || retired} />
      <Field label="Colour" name="colour" defaultValue={variant?.colour} disabled={locked || retired} />
      <Field label="Processor" name="processor" defaultValue={variant?.processor} disabled={locked || retired} />
      <Field label="GPU" name="gpu" defaultValue={variant?.gpu} disabled={locked || retired} />
      <Field label="Connectivity" name="connectivity" defaultValue={variant?.connectivity} disabled={locked || retired} />
      <Field label="Case size (mm)" name="caseSizeMm" type="number" defaultValue={variant?.caseSizeMm} disabled={locked || retired} />
      <Field label="Market (two letters)" name="marketCode" placeholder="IN" defaultValue={variant?.marketCode} disabled={locked || retired} />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        {!locked && !retired && <button type="submit" className={button}>{variant ? "Save variant" : "Add variant"}</button>}
        {variant && !retired && !locked && <button type="button" onClick={retire} className={ghost}>Retire variant</button>}
        {locked && <span className="text-sm text-muted">Verified: changes go through the curator process.</span>}
        {retired && <span className="text-sm text-muted">Retired on {variant?.retiredAt}.</span>}
        <Message text={message} />
      </div>
    </form>
  );
}

/** Adds a retailer link to one exact variant. */
export function ListingForm({ productId, variantId, retailers }: { productId: string; variantId: string; retailers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await send(`/api/admin/catalogue/${productId}/listings`, "POST", { variantId, ...formBody(event.currentTarget) });
    setMessage(result.ok ? "Link added." : result.error ?? "Could not add the link.");
    if (result.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-label="Add retailer link">
      <Select label="Retailer" name="retailerId" required options={retailers.map((r) => ({ value: r.id, label: r.name }))} />
      <Field label="Product link (https)" name="productUrl" type="url" required />
      <Field label="Retailer product code" name="retailerSku" />
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" className={button}>Add link</button>
        <Message text={message} />
      </div>
    </form>
  );
}

/** Edits or removes one retailer link. Checking a link is a separate verification step. */
export function ListingRow({ productId, listing }: { productId: string; listing: { id: string; retailerName: string; productUrl: string; retailerSku: string | null; linkStatus: string } }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await send(`/api/admin/catalogue/${productId}/listings`, "PATCH", { listingId: listing.id, ...formBody(event.currentTarget) });
    setMessage(result.ok ? "Link saved." : result.error ?? "Could not save.");
    if (result.ok) router.refresh();
  }
  async function remove() {
    if (!window.confirm(`Remove the ${listing.retailerName} link for this variant?`)) return;
    const result = await send(`/api/admin/catalogue/${productId}/listings`, "DELETE", { listingId: listing.id });
    setMessage(result.ok ? "Link removed." : result.error ?? "Could not remove.");
    if (result.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-4" aria-label={`Link at ${listing.retailerName}`}>
      <p className="text-sm font-semibold sm:col-span-4">{listing.retailerName} · checked: {listing.linkStatus}</p>
      <Field label="Product link (https)" name="productUrl" type="url" required defaultValue={listing.productUrl} />
      <Field label="Retailer code" name="retailerSku" defaultValue={listing.retailerSku} />
      <Select label="Link state" name="linkStatus" options={LINK_STATES} defaultValue={listing.linkStatus === "checked" ? null : listing.linkStatus} />
      <div className="flex items-end gap-2">
        <button type="submit" className={button}>Save</button>
        <button type="button" onClick={remove} className={ghost}>Remove</button>
      </div>
      <Message text={message} />
    </form>
  );
}

/** Records a verified price for one exact variant. The source is required. */
export function PriceForm({ productId, variantId, retailers }: { productId: string; variantId: string; retailers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await send(`/api/admin/catalogue/${productId}/prices`, "POST", { variantId, ...formBody(event.currentTarget) });
    setMessage(result.ok ? "Price recorded." : result.error ?? "Could not record the price.");
    if (result.ok) router.refresh();
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3" aria-label="Record verified price">
      <Field label="Price (INR)" name="amount" type="number" required />
      <Field label="Date observed" name="observedOn" type="date" required />
      <Select label="Retailer (must have a link)" name="retailerId" options={retailers.map((r) => ({ value: r.id, label: r.name }))} />
      <Field label="Source link (https)" name="sourceUrl" type="url" required />
      <Field label="Source title" name="sourceTitle" required />
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" className={button}>Record price</button>
        <Message text={message} />
      </div>
    </form>
  );
}
