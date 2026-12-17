import { NextResponse } from "next/server";
import { z } from "zod";
import { collectionDtoFor, listLibrary } from "@/lib/personal-knowledge/library";
import { canMutate, error, invalidJson, requireWorkspaceSession } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ collectionId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { collectionId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(collectionId)) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const collection = await collectionDtoFor(session, collectionId);
  if (collection.response || !collection.collection) return collection.response;
  const result = await listLibrary(session, request.url, collectionId);
  if (result.response || !result.body) return result.response;
  return NextResponse.json({ data: { ...result.body.data, collection: collection.collection }, page: result.body.page }, { headers: { "Cache-Control": "private, no-store" } });
}

const schema = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export async function PATCH(request: Request, context: RouteContext) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { collectionId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(collectionId)) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return invalidJson(); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_COLLECTION", "Collection names must be between 1 and 80 characters.");
  const result = await session.client.from("personal_collections").update({ name: parsed.data.name, updated_at: new Date().toISOString() })
    .eq("owner_id", session.userId).eq("id", collectionId).select("id, name, updated_at").maybeSingle();
  if (result.error?.code === "23505") return error(409, "COLLECTION_NAME_EXISTS", "A collection with that name already exists.");
  if (result.error) return error(503, "COLLECTION_WRITE_FAILED", "The collection could not be updated.");
  if (!result.data) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
  const count = await session.client.from("personal_saved_items").select("id", { count: "exact", head: true })
    .eq("owner_id", session.userId).eq("collection_id", collectionId);
  if (count.error) return error(503, "LIBRARY_READ_FAILED", "Collection details could not be loaded.");
  return NextResponse.json({ data: { id: result.data.id, name: result.data.name, itemCount: count.count ?? 0, updatedAt: result.data.updated_at, actions: { rename: true } } }, { headers: { "Cache-Control": "private, no-store" } });
}
