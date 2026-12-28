import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { addPrice } from "@/server/catalogue-admin";
import { validatePrice } from "@/lib/catalogue-validation";
import { istDateString } from "@/lib/date-range";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Records a verified price for one exact variant. Body: variantId, amount, observedOn, sourceUrl, sourceTitle,
 * and optionally retailerId. Prices are append-only: a correction is a new row with its own date and source.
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

  const input = validatePrice(body, istDateString(new Date(guard.admin.nowMs)));
  if (!input.ok) return badRequest(input.error);
  try {
    const priceId = await addPrice(guard.admin.db, id, body.variantId, input.value);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.price.create", priceId, { productId: id, variantId: body.variantId });
    publishCatalogueChange();
    return NextResponse.json({ ok: true, id: priceId }, { status: 201 });
  } catch (error) {
    return catalogueFailure(error);
  }
}
