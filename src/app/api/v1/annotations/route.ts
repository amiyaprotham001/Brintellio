import { NextResponse } from "next/server";
import { z } from "zod";
import { annotationDto, listAnnotations } from "@/lib/personal-knowledge/annotations";
import { canMutate, error, invalidJson, requireWorkspaceSession, resolveKnowledgeResources, type AnnotationRow, type KnowledgeResourceType } from "@/lib/personal-knowledge/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  const result = await listAnnotations(session, request.url);
  return result.response ?? NextResponse.json(result.body, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!canMutate(request)) return error(403, "CROSS_ORIGIN_MUTATION", "The request origin is not permitted.");
  const { session, response } = await requireWorkspaceSession();
  if (response) return response;
  let raw: unknown;
  try { raw = await request.json(); } catch { return invalidJson(); }
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return error(400, "INVALID_ANNOTATION", "The note or highlight content is invalid.");
  if (parsed.data.kind === "highlight" && (!parsed.data.highlightedText?.trim() || !parsed.data.sourceReference)) {
    return error(400, "INVALID_HIGHLIGHT", "Highlights require exact text and a source location.");
  }
  const resourceType = parsed.data.resource.type as KnowledgeResourceType;
  const resourceResult = await resolveKnowledgeResources(session, resourceType, [parsed.data.resource.id]);
  if (resourceResult.response || !resourceResult.byId) return resourceResult.response;
  const resource = resourceResult.byId.get(parsed.data.resource.id);
  if (!resource) return error(404, "RESOURCE_NOT_FOUND", "The selected resource is unavailable.");
  let collectionName: string | null = null;
  if (parsed.data.collectionId) {
    const collection = await session.client.from("personal_collections").select("id, name")
      .eq("id", parsed.data.collectionId).eq("owner_id", session.userId).maybeSingle();
    if (collection.error) return error(503, "ANNOTATION_READ_FAILED", "The selected collection could not be verified.");
    if (!collection.data) return error(404, "COLLECTION_NOT_FOUND", "Collection was not found.");
    collectionName = collection.data.name;
  }
  const inserted = await session.client.from("personal_annotations").insert({
    owner_id: session.userId,
    workspace_id: resource.workspaceId,
    kind: parsed.data.kind,
    title: parsed.data.title?.trim() || null,
    body: parsed.data.body,
    highlighted_text: parsed.data.kind === "highlight" ? parsed.data.highlightedText : null,
    resource_type: resource.type,
    resource_id: resource.id,
    source_reference: parsed.data.sourceReference,
    collection_id: parsed.data.collectionId,
    origin: "user",
  }).select(annotationSelect).single();
  if (inserted.error || !inserted.data) return error(503, "ANNOTATION_WRITE_FAILED", "The note or highlight could not be saved.");
  return NextResponse.json({ data: annotationDto(inserted.data as AnnotationRow, resource, collectionName) }, {
    status: 201,
    headers: { "Cache-Control": "private, no-store" },
  });
}

const sourceReferenceSchema = z.object({
  pageNumber: z.number().int().positive().nullable(),
  pageReference: z.string().trim().max(200).nullable(),
  locator: z.string().trim().max(500).nullable(),
}).strict().nullable().refine((value) => value === null || value.pageNumber !== null || Boolean(value.pageReference) || Boolean(value.locator));
const createSchema = z.object({
  kind: z.enum(["note", "highlight"]),
  title: z.string().max(120).nullable().optional(),
  body: z.string().min(1).max(10000).refine((value) => Boolean(value.trim())),
  highlightedText: z.string().max(5000).optional(),
  resource: z.object({ type: z.enum(["article", "research", "document", "topic"]), id: z.string().uuid() }).strict(),
  sourceReference: sourceReferenceSchema,
  collectionId: z.string().uuid().nullable(),
}).strict();

const annotationSelect = "id, kind, title, body, highlighted_text, resource_type, resource_id, source_reference, collection_id, origin, created_at, updated_at";
