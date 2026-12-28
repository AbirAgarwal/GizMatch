import { NextResponse } from "next/server";
import { currentAdminFromRequest } from "@/server/admin-guard";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { getCatalogueProduct, updateProductCore } from "@/server/catalogue-admin";
import { validateProduct } from "@/lib/catalogue-validation";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/** Returns one product with its exact variants, retailer links and verified prices. */
export async function GET(request: Request, { params }: Ctx) {
  const admin = await currentAdminFromRequest(request);
  if (!admin) return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);
  try {
    const detail = await getCatalogueProduct(admin.db, id);
    if (!detail) return badRequest("Not found.", 404);
    return NextResponse.json({ ok: true, ...detail });
  } catch {
    return catalogueFailure(new Error("read"));
  }
}

/** Edits a product's descriptive fields and publication status. Does not touch variants, links or prices. */
export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const input = validateProduct((parsed.body ?? {}) as Record<string, unknown>);
  if (!input.ok) return badRequest(input.error);

  try {
    const updated = await updateProductCore(guard.admin.db, id, input.value);
    if (!updated) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.product.update", id, {
      publicationStatus: input.value.publicationStatus,
    });
    publishCatalogueChange();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return catalogueFailure(error);
  }
}
