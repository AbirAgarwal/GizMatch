import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { categoryOfProduct, setProductSpecs } from "@/server/catalogue-admin";
import { validateSmartphoneSpecs } from "@/lib/smartphone-specs";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Sets the specification values for a smartphone. Fields left empty become unknown. Only smartphones are
 * accepted for now; other categories are refused until their field definitions exist.
 */
export async function PUT(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  try {
    const category = await categoryOfProduct(guard.admin.db, id);
    if (!category) return badRequest("Not found.", 404);
    if (category !== "smartphones") return badRequest("Specification editing is available for smartphones only at present.");
    const input = validateSmartphoneSpecs((parsed.body ?? {}) as Record<string, unknown>);
    if (!input.ok) return badRequest(input.error);
    await setProductSpecs(guard.admin.db, id, category, input.value as Record<string, number | string | boolean | null>);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.product.specs", id, {
      fields: Object.keys(input.value).filter((k) => input.value[k] !== null).length,
    });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}
