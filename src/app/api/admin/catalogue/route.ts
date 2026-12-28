import { NextResponse } from "next/server";
import { currentAdminFromRequest } from "@/server/admin-guard";
import { readJson, sameOrigin } from "@/server/request";
import { recordAudit } from "@/server/admin-auth";
import { CatalogueError, createProduct, listCatalogueProducts, upsertRetailer } from "@/server/catalogue-admin";
import { validateProduct } from "@/lib/catalogue-validation";
import { istDateString } from "@/lib/date-range";
import { publishCatalogueChange } from "@/server/catalogue-revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 16 * 1024;
const SLUG = /^[a-z0-9-]{3,80}$/;
const ID = /^[a-z0-9-]{1,60}$/;

/** Lists every product for the catalogue administration page. */
export async function GET(request: Request) {
  const admin = await currentAdminFromRequest(request);
  if (!admin) return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
  try {
    const products = await listCatalogueProducts(admin.db);
    return NextResponse.json({ ok: true, products });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not load the catalogue." }, { status: 503 });
  }
}

/**
 * Creates a product or a retailer. The action field selects which. Each creation requires a source, so no product
 * enters the catalogue without a named origin for its details.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  const admin = await currentAdminFromRequest(request);
  if (!admin) return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  const body = (parsed.body ?? {}) as Record<string, unknown>;

  try {
    if (body.action === "retailer") {
      if (typeof body.id !== "string" || !ID.test(body.id)) return fail("Retailer identifier must be lower-case letters, digits or hyphens.");
      if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.length > 120) return fail("Retailer name must be 2 to 120 characters.");
      await upsertRetailer(admin.db, { id: body.id, name: body.name.trim(), homepage: String(body.homepage ?? "") });
      await recordAudit(admin.db, admin.admin.id, "catalogue.retailer.upsert", body.id, {});
      publishCatalogueChange();
      return NextResponse.json({ ok: true });
    }

    if (body.action === "product") {
      const input = validateProduct(body);
      if (!input.ok) return fail(input.error);
      if (typeof body.slug !== "string" || !SLUG.test(body.slug)) return fail("Slug must be 3 to 80 lower-case letters, digits or hyphens.");
      if (typeof body.brandId !== "string" || !ID.test(body.brandId)) return fail("Brand is not recognised.");
      if (typeof body.categoryId !== "string" || !ID.test(body.categoryId)) return fail("Category is not recognised.");
      if (typeof body.sourceName !== "string" || body.sourceName.trim().length < 2) return fail("A source name is required for every product.");
      if (typeof body.sourceUrl !== "string" || !/^https:\/\//.test(body.sourceUrl)) return fail("A source link starting with https:// is required for every product.");

      const id = await createProduct(
        admin.db,
        {
          ...input.value,
          slug: body.slug,
          brandId: body.brandId,
          categoryId: body.categoryId,
          sourceName: body.sourceName.trim(),
          sourceUrl: body.sourceUrl,
        },
        istDateString(new Date(admin.nowMs))
      );
      await recordAudit(admin.db, admin.admin.id, "catalogue.product.create", id, { status: input.value.publicationStatus });
      publishCatalogueChange();
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    return fail("Unknown action.");
  } catch (error) {
    return catalogueFailure(error);
  }
}

function fail(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 422 });
}

/** Maps a catalogue error to a safe response. Raw database text is never returned. */
function catalogueFailure(error: unknown) {
  if (error instanceof CatalogueError) {
    const status = error.code === "conflict" ? 409 : error.code === "not_found" ? 404 : error.code === "locked" || error.code === "not_allowed" ? 403 : 422;
    return NextResponse.json({ ok: false, error: error.message }, { status });
  }
  return NextResponse.json({ ok: false, error: "Could not save the change." }, { status: 503 });
}
