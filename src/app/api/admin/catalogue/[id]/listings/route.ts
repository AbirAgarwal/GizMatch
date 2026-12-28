import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { addListing, updateListing, deleteListing } from "@/server/catalogue-admin";
import { validateListing, validateProductUrl } from "@/lib/catalogue-validation";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
const LINK_STATES = ["unverified", "broken", "removed"] as const;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Adds a retailer link to one exact variant. Body: variantId, retailerId, productUrl, retailerSku.
 * The variant must belong to this product; the database and the catalogue operation both check.
 */
export async function POST(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const body = (parsed.body ?? {}) as Record<string, unknown>;
  if (typeof body.variantId !== "string" || !UUID.test(body.variantId)) return badRequest("Variant is not recognised.");

  const input = validateListing(body);
  if (!input.ok) return badRequest(input.error);
  try {
    const listingId = await addListing(guard.admin.db, id, body.variantId, input.value);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.listing.create", listingId, { productId: id, variantId: body.variantId });
    publishCatalogueChange();
    return NextResponse.json({ ok: true, id: listingId }, { status: 201 });
  } catch (error) {
    return catalogueFailure(error);
  }
}

/** Changes a link's address, retailer code or check state (broken or removed), or removes the link. */
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);
  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const body = (parsed.body ?? {}) as Record<string, unknown>;
  if (typeof body.listingId !== "string" || !UUID.test(body.listingId)) return badRequest("Link is not recognised.", 404);

  const url = validateProductUrl(body.productUrl);
  if (!url.ok) return badRequest(url.error);
  const status = body.linkStatus === undefined ? "unverified" : body.linkStatus;
  if (!(LINK_STATES as readonly string[]).includes(String(status))) {
    return badRequest("A link can only be unverified, broken or removed from here. Checks happen in the verification process.");
  }
  const sku = typeof body.retailerSku === "string" && body.retailerSku.trim() ? body.retailerSku.trim().slice(0, 80) : null;
  try {
    const updated = await updateListing(guard.admin.db, id, body.listingId, {
      productUrl: url.value,
      retailerSku: sku,
      linkStatus: status as (typeof LINK_STATES)[number],
    });
    if (!updated) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.listing.update", body.listingId, { productId: id, linkStatus: String(status) });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}

/** Removes a retailer link. Prices already recorded keep their own source and are not removed. */
export async function DELETE(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);
  const parsed = await readJson(request, 1024);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const listingId = (parsed.body as Record<string, unknown> | null)?.listingId;
  if (typeof listingId !== "string" || !UUID.test(listingId)) return badRequest("Link is not recognised.", 404);
  try {
    const removed = await deleteListing(guard.admin.db, id, listingId);
    if (!removed) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.listing.delete", listingId, { productId: id });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}
