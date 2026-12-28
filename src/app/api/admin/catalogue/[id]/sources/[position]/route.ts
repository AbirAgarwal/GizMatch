import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { categoryOfProduct, removeProductSource, updateProductSource } from "@/server/catalogue-admin";
import { fieldLabel, sourceFieldsFor, validateProvenanceFields } from "@/lib/source-management";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
type Ctx = { params: Promise<{ id: string; position: string }> };

function parsePosition(text: string): number | null {
  return /^\d{1,4}$/.test(text) ? Number(text) : null;
}

/**
 * Changes the fields, date or note of a source attached to a product. The source's link, name and type are shared
 * with other products, so they are changed only through the source itself, not here.
 */
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id, position: raw } = await params;
  const position = parsePosition(raw);
  if (!UUID.test(id) || position === null) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  try {
    const category = await categoryOfProduct(guard.admin.db, id);
    if (!category) return badRequest("Not found.", 404);
    const body = (parsed.body ?? {}) as Record<string, unknown>;
    const allowed = sourceFieldsFor(category).map((f) => f.key);
    const today = new Date().toISOString().slice(0, 10);
    const input = validateProvenanceFields(body, allowed, today);
    if (!input.ok) return badRequest(input.error);
    const updated = await updateProductSource(
      guard.admin.db,
      id,
      position,
      { fields: input.value.fields, checkedOn: input.value.checkedOn, notes: input.value.notes },
      (k) => fieldLabel(category, k)
    );
    if (!updated) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.source.update", id, { position, fields: input.value.fields.length });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}

/** Removes a source from a product. The association is kept for history and hidden from the public page. */
export async function DELETE(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id, position: raw } = await params;
  const position = parsePosition(raw);
  if (!UUID.test(id) || position === null) return badRequest("Not found.", 404);
  try {
    const removed = await removeProductSource(guard.admin.db, id, position);
    if (!removed) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.source.remove", id, { position });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}
