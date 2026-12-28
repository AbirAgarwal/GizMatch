import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { addProductSource, categoryOfProduct } from "@/server/catalogue-admin";
import { fieldLabel, sourceFieldsFor, validateSourceInput } from "@/lib/source-management";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/** Attaches a source to a product, recording the fields it supports and how it was classified. */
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
    const allowed = sourceFieldsFor(category).map((f) => f.key);
    const today = new Date().toISOString().slice(0, 10);
    const input = validateSourceInput((parsed.body ?? {}) as Record<string, unknown>, allowed, today);
    if (!input.ok) return badRequest(input.error);
    const position = await addProductSource(guard.admin.db, id, input.value, (k) => fieldLabel(category, k));
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.source.add", id, {
      position,
      sourceType: input.value.sourceType,
      fields: input.value.fields.length,
    });
    publishCatalogueChange();
    return NextResponse.json({ ok: true, position }, { status: 201 });
  } catch (error) {
    return catalogueFailure(error);
  }
}
