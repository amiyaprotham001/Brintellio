import { NextResponse } from "next/server";
import { z } from "zod";
import { annotationDtoFor } from "@/lib/personal-knowledge/annotations";
import { canMutate, error, requireWorkspaceSession, type AnnotationRow } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ annotationId: string }> };
const idSchema = z.string().uuid();
const patchSchema = z.object({
  title: z.string().max(120).nullable().optional(),
  body: z.string().min(1).max(10000).refine((value) => Boolean(value.trim())).optional(),
  collectionId: z.string().uuid().nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const selectFields = "id, kind, title, body, highlighted_text, resource_type, resource_id, source_reference, collection_id, origin, created_at, updated_at";

export async function PATCH(request: Request, context: RouteContext) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { annotationId } = await context.params;
  if (!idSchema.safeParse(annotationId).success) return error(404, "ANNOTATION_NOT_FOUND", "Annotation was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return error(400, "INVALID_JSON", "Request body must be valid JSON."); }
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_ANNOTATION", "The annotation changes are invalid.");
  if (parsed.data.collectionId) {
    const collection = await session.client.from("personal_collections").select("id")
      .eq("id", parsed.data.collectionId).eq("owner_id", session.userId).maybeSingle();
    if (collection.error) return error(503, "ANNOTATION_READ_FAILED", "The selected collection could not be verified.");
    if (!collection.data) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
  }
  const values: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("title" in parsed.data) values.title = parsed.data.title?.trim() || null;
  if (parsed.data.body !== undefined) values.body = parsed.data.body;
  if ("collectionId" in parsed.data) values.collection_id = parsed.data.collectionId;
  const result = await session.client.from("personal_annotations").update(values).eq("id", annotationId).eq("owner_id", session.userId)
    .select(selectFields).maybeSingle();
  if (result.error) return error(503, "ANNOTATION_WRITE_FAILED", "The annotation could not be updated.");
  if (!result.data) return error(404, "ANNOTATION_NOT_FOUND", "Annotation was not found.");
  const mapped = await annotationDtoFor(session, result.data as AnnotationRow);
  if (mapped.response || !mapped.item) return mapped.response;
  return NextResponse.json({ data: mapped.item }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { annotationId } = await context.params;
  if (!idSchema.safeParse(annotationId).success) return error(404, "ANNOTATION_NOT_FOUND", "Annotation was not found.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const result = await session.client.from("personal_annotations").delete().eq("owner_id", session.userId).eq("id", annotationId).select("id").maybeSingle();
  if (result.error) return error(503, "ANNOTATION_WRITE_FAILED", "The annotation could not be deleted.");
  if (!result.data) return error(404, "ANNOTATION_NOT_FOUND", "Annotation was not found.");
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
}
