import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { duplicateProduct } from "@/server/catalogue-admin";
import { badRequest, catalogueFailure, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024;
const SLUG = /^[a-z0-9][a-z0-9-]{2,79}$/;
type Ctx = { params: Promise<{ id: string }> };

/** Creates a draft copy of a product as a starting template. The copy is never published automatically. */
export async function POST(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const body = (parsed.body ?? {}) as Record<string, unknown>;
  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!SLUG.test(slug)) return badRequest("Slug must be 3 to 80 lower-case letters, digits or hyphens.");
  if (name.length < 2 || name.length > 120) return badRequest("Name must be 2 to 120 characters.");
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (model.length < 1 || model.length > 120) return badRequest("The copy needs its own model number, 1 to 120 characters.");

  try {
    const today = new Date().toISOString().slice(0, 10);
    const newId = await duplicateProduct(guard.admin.db, id, { slug, name, model }, today);
    if (!newId) return badRequest("Not found.", 404);
    await recordAudit(guard.admin.db, guard.admin.admin.id, "catalogue.product.duplicate", newId, { from: id });
    publishCatalogueChange();
    return NextResponse.json({ ok: true, id: newId }, { status: 201 });
  } catch (error) {
    return catalogueFailure(error);
  }
}
