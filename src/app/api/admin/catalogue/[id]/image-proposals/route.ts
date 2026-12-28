import { NextResponse } from "next/server";
import { readJson } from "@/server/request";
import { getCatalogueProduct } from "@/server/catalogue-admin";
import { badRequest, guardCatalogueWrite, UUID } from "@/server/catalogue-api";
import { repoImageRecords } from "@/lib/repo-images";
import {
  PROPOSAL_SCHEMA, validateAddChange, validateRemoveChange, validateReorderChange, type ImageProposal,
} from "@/lib/image-proposals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/**
 * Validates an image change and returns it as a proposal file. Nothing is written: the file is downloaded by the admin
 * and applied locally with scripts/catalog/images/apply-proposals.ts, which opens a reviewed pull request.
 */
export async function POST(request: Request, { params }: Ctx) {
  const guard = await guardCatalogueWrite(request);
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID.test(id)) return badRequest("Not found.", 404);

  const parsed = await readJson(request, MAX_BYTES);
  if (!parsed.ok) return badRequest("Invalid request.", 400);
  const input = (parsed.body ?? {}) as Record<string, unknown>;

  const detail = await getCatalogueProduct(guard.admin.db, id);
  if (!detail) return badRequest("Not found.", 404);
  const productId = detail.product.slug;
  const today = new Date().toISOString().slice(0, 10);
  const current = repoImageRecords().filter((r) => r.productId === productId).map((r) => r.file);

  const kind = input.kind;
  let change;
  if (kind === "add") {
    const r = validateAddChange({ ...input, productId }, today);
    if (!r.ok) return badRequest(r.error);
    change = r.value;
  } else if (kind === "remove") {
    const r = validateRemoveChange({ ...input, productId });
    if (!r.ok) return badRequest(r.error);
    change = r.value;
  } else if (kind === "reorder") {
    const r = validateReorderChange({ ...input, productId }, current);
    if (!r.ok) return badRequest(r.error);
    change = r.value;
  } else {
    return badRequest("Unknown change type.");
  }

  const proposal: ImageProposal = {
    schema: PROPOSAL_SCHEMA,
    proposalId: crypto.randomUUID(),
    createdOn: today,
    change,
  };
  return new NextResponse(JSON.stringify(proposal, null, 2) + "\n", {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="image-proposal-${productId}-${proposal.proposalId.slice(0, 8)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
