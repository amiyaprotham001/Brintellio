import { NextResponse } from "next/server";
import { z } from "zod";
import { savedItemDtoFor } from "@/lib/personal-knowledge/library";
import { canMutate, error, invalidJson, requireWorkspaceSession, type SavedRow } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ savedItemId: string }> };
const idSchema = z.string().uuid();
const moveSchema = z.object({ collectionId: z.string().uuid().nullable() }).strict();

export async function PATCH(request: Request, context: RouteContext) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { savedItemId } = await context.params;
  if (!idSchema.safeParse(savedItemId).success) return error(404, "SAVED_ITEM_NOT_FOUND", "Saved resource was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return invalidJson(); }
  const parsed = moveSchema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_COLLECTION", "The selected collection is invalid.");
  if (parsed.data.collectionId) {
    const collection = await session.client.from("personal_collections").select("id").eq("id", parsed.data.collectionId).eq("owner_id", session.userId).maybeSingle();
    if (collection.error) return error(503, "LIBRARY_READ_FAILED", "The selected collection could not be verified.");
    if (!collection.data) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
  }
  const updated = await session.client.from("personal_saved_items").update({ collection_id: parsed.data.collectionId })
    .eq("id", savedItemId).eq("owner_id", session.userId)
    .select("id, owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id, tags, saved_at").maybeSingle();
  if (updated.error) return error(503, "LIBRARY_WRITE_FAILED", "The saved resource could not be moved.");
  if (!updated.data) return error(404, "SAVED_ITEM_NOT_FOUND", "Saved resource was not found.");
  const result = await savedItemDtoFor(session, updated.data as SavedRow);
  if (result.response || !result.item) return result.response;
  return NextResponse.json({ data: result.item }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { savedItemId } = await context.params;
  if (!idSchema.safeParse(savedItemId).success) return error(404, "SAVED_ITEM_NOT_FOUND", "Saved resource was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const result = await session.client.from("personal_saved_items").delete().eq("owner_id", session.userId).eq("id", savedItemId).select("id").maybeSingle();
  if (result.error) return error(503, "LIBRARY_WRITE_FAILED", "The saved resource could not be removed.");
  if (!result.data) return error(404, "SAVED_ITEM_NOT_FOUND", "Saved resource was not found.");
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}
