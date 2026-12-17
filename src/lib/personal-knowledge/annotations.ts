import {
  applyCursor,
  collectionsFor,
  makeCursor,
  pageSize,
  parseCursor,
  readyDocuments,
  type AnnotationRow,
  type KnowledgeSession,
} from "./server";
import { error } from "./server";

type AnnotationSort = "recent" | "oldest";

function escapeFilter(value: string) {
  return value.replace(/[\\%_*,()]/g, "\\$&");
}

export function annotationDto(row: AnnotationRow, resource: { id: string; title: string }, collectionName: string | null) {
  const source = row.source_reference;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    origin: row.origin,
    highlightedText: row.highlighted_text,
    resource: { id: resource.id, type: "document" as const, title: resource.title },
    sourceReference: source ? {
      pageNumber: typeof source.pageNumber === "number" ? source.pageNumber : null,
      pageReference: typeof source.pageReference === "string" ? source.pageReference : null,
      locator: typeof source.locator === "string" ? source.locator : null,
    } : null,
    collectionId: row.collection_id,
    collectionName,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    actions: { edit: true, delete: true, move: true },
  };
}

export async function annotationDtoFor(session: KnowledgeSession, row: AnnotationRow) {
  const { byId, response } = await readyDocuments(session, [row.resource_id]);
  if (response || !byId) return { item: null, response };
  const resource = byId.get(row.resource_id);
  if (!resource) return { item: null, response: error(404, "ANNOTATION_NOT_FOUND", "Annotation was not found.") };
  let collectionName: string | null = null;
  if (row.collection_id) {
    const collection = await session.client.from("personal_collections").select("name").eq("id", row.collection_id).eq("owner_id", session.userId).maybeSingle();
    if (collection.error) return { item: null, response: error(503, "ANNOTATION_READ_FAILED", "The annotation could not be loaded.") };
    collectionName = collection.data?.name ?? null;
  }
  return { item: annotationDto(row, resource, collectionName), response: null };
}

export async function listAnnotations(session: KnowledgeSession, requestUrl: string) {
  const params = new URL(requestUrl).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const kind = params.get("kind") ?? "all";
  const resourceType = params.get("resourceType") ?? "all";
  const collectionId = params.get("collectionId");
  const sort = (params.get("sort") ?? "recent") as AnnotationSort;
  const cursor = parseCursor(params.get("cursor"), sort, ["updated_at"]);
  if (q.length > 200 || !["all", "note", "highlight"].includes(kind)
    || !["all", "article", "document"].includes(resourceType)
    || (collectionId && collectionId !== "none" && !/^[0-9a-f-]{36}$/i.test(collectionId))
    || !["recent", "oldest"].includes(sort)) {
    return { body: null, response: error(400, "INVALID_ANNOTATION_QUERY", "The annotation query is invalid.") };
  }
  if (resourceType === "article") return { body: null, response: error(422, "RESOURCE_TYPE_UNAVAILABLE", "Article annotations are unavailable until a news source is enabled.") };
  if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The annotation cursor is invalid.") };
  let rows: AnnotationRow[] = [];
  if (resourceType === "all" || resourceType === "document") {
    let query = session.client.from("personal_annotations")
      .select("id, kind, title, body, highlighted_text, resource_id, source_reference, collection_id, origin, created_at, updated_at")
      .eq("owner_id", session.userId);
    if (kind !== "all") query = query.eq("kind", kind);
    if (collectionId === "none") query = query.is("collection_id", null);
    else if (collectionId) query = query.eq("collection_id", collectionId);
    if (q) {
      const pattern = `*${escapeFilter(q)}*`;
      query = query.or(`title.ilike.${pattern},body.ilike.${pattern},highlighted_text.ilike.${pattern}`);
    }
    query = applyCursor(query, cursor ?? null, sort);
    query = query.order("updated_at", { ascending: sort === "oldest" }).order("id", { ascending: sort === "oldest" }).limit(pageSize + 1);
    const result = await query;
    if (result.error) return { body: null, response: error(503, "ANNOTATION_READ_FAILED", "Notes and highlights could not be loaded.") };
    rows = (result.data ?? []) as AnnotationRow[];
  }
  const { rows: collectionRows, response: collectionError } = await collectionsFor(session);
  if (collectionError || !collectionRows) return { body: null, response: collectionError };
  const pageRows = rows.slice(0, pageSize);
  const nextCursor = rows.length > pageSize && pageRows.length
    ? makeCursor(sort, "updated_at", pageRows.at(-1)!.updated_at, pageRows.at(-1)!.id)
    : null;
  const documents = await readyDocuments(session, pageRows.map((row) => row.resource_id));
  if (documents.response || !documents.byId) return { body: null, response: documents.response };
  const collections = new Map(collectionRows.map((row) => [row.id, row.name]));
  const annotations = pageRows.flatMap((row) => {
    const document = documents.byId!.get(row.resource_id);
    return document ? [annotationDto(row, document, row.collection_id ? collections.get(row.collection_id) ?? null : null)] : [];
  });
  return { body: { data: { annotations, collections: collectionRows.map(({ id, name }) => ({ id, name })), capabilities: { createNote: true, createHighlight: true, associateCollection: true } }, page: { nextCursor } }, response: null };
}

export async function findAnnotationResources(session: KnowledgeSession, requestUrl: string) {
  const params = new URL(requestUrl).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const type = params.get("type");
  const id = params.get("id");
  const cursor = parseCursor(params.get("cursor"), "title", ["original_filename"]);
  if (q.length > 200 || !["article", "document"].includes(type ?? "") || (id && !/^[0-9a-f-]{36}$/i.test(id))) {
    return { body: null, response: error(400, "INVALID_RESOURCE_QUERY", "The resource query is invalid.") };
  }
  if (type === "article") return { body: null, response: error(422, "RESOURCE_TYPE_UNAVAILABLE", "Article annotations are unavailable until a news source is enabled.") };
  if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
  let rows: { id: string; original_filename: string }[] = [];
  if (type === "document") {
    let query = session.client.from("storage_assets").select("id, original_filename")
      .eq("owner_id", session.userId).eq("kind", "document").eq("status", "ready");
    if (id) query = query.eq("id", id);
    if (q) query = query.ilike("original_filename", `%${escapeFilter(q)}%`);
    query = applyCursor(query, cursor ?? null, "title").order("original_filename", { ascending: true }).order("id", { ascending: true }).limit(pageSize + 1);
    const result = await query;
    if (result.error) return { body: null, response: error(503, "RESOURCE_READ_FAILED", "Authorized documents could not be searched.") };
    rows = (result.data ?? []) as { id: string; original_filename: string }[];
  }
  const pageRows = rows.slice(0, pageSize);
  const nextCursor = rows.length > pageSize && pageRows.length
    ? makeCursor("title", "original_filename", pageRows.at(-1)!.original_filename, pageRows.at(-1)!.id)
    : null;
  return { body: { data: pageRows.map((row) => ({ id: row.id, type: "document" as const, title: row.original_filename })), page: { nextCursor } }, response: null };
}
