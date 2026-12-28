import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { categoryOfProduct, retireVariant, updateVariant } from "@/server/catalogue-admin";
import { validateVariant } from "@/lib/catalogue-validation";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
type Ctx = { params: Promise<{ id: string; variantId: string }> };

/**
 * Edits an exact variant, or retires it when body.action is "retire". A variant is never deleted, because
 * prices and links point at it. A verified variant is changed only by a curator, and the database refuses otherwise.
 */
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id, variantId } = await params;
  if (!UUID.test(id) || !UUID.test(variantId)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const body = (parsed.body ?? {}) as Record<string, unknown>;

  try {
    if (body.action === "retire") {
      const retired = await retireVariant(guard.admin.db, id, variantId);
      if (!retired) return badRequest("Not found, or already retired.", 404);
      await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.variant.retire", variantId, { productId: id });
      publishCatalogueChange();
      return NextResponse.json({ ok: true });
    }
    const category = await categoryOfProduct(guard.admin.db, id);
    if (!category) return badRequest("Not found.", 404);
    const input = validateVariant(body, category);
    if (!input.ok) return badRequest(input.error);
    const updated = await updateVariant(guard.admin.db, id, variantId, input.value);
    if (!updated) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.variant.update", variantId, { productId: id });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}
