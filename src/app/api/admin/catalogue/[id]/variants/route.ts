import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { categoryOfProduct, createVariant } from "@/server/catalogue-admin";
import { validateVariant } from "@/lib/catalogue-validation";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/** Adds an exact variant to a product. The variant starts unverified; verification is a separate process. */
export async function POST(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  try {
    const category = await categoryOfProduct(guard.admin.db, id);
    if (!category) return badRequest("Not found.", 404);
    const input = validateVariant((parsed.body ?? {}) as Record<string, unknown>, category);
    if (!input.ok) return badRequest(input.error);
    const variantId = await createVariant(guard.admin.db, id, input.value);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.variant.create", variantId, { productId: id });
    publishCatalogueChange();
    return NextResponse.json({ ok: true, id: variantId }, { status: 201 });
  } catch (error) {
    return catalogueFailure(error);
  }
}
