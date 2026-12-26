import {
  applyCursor,
  collectionsFor,
  makeCursor,
  pageSize,
  parseCursor,
  resolveKnowledgeResources,
  type KnowledgeResource,
  type KnowledgeResourceType,
  type AnnotationRow,
  type KnowledgeSession,
} from "./server";
import { error } from "./server";

type AnnotationSort = "recent" | "oldest";

function escapeFilter(value: string) {
  return value.replace(/[\\%_*,()]/g, "\\$&");
}

export function annotationDto(row: AnnotationRow, resource: KnowledgeResource, collectionName: string | null) {
  const source = row.source_reference;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    origin: row.origin,
    highlightedText: row.highlighted_text,
    resource: { id: resource.id, type: resource.type, title: resource.title },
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
  const { byId, response } = await resolveKnowledgeResources(session, row.resource_type, [row.resource_id]);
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
    || !["all", "article", "research", "document", "topic"].includes(resourceType)
    || (collectionId && collectionId !== "none" && !/^[0-9a-f-]{36}$/i.test(collectionId))
    || !["recent", "oldest"].includes(sort)) {
    return { body: null, response: error(400, "INVALID_ANNOTATION_QUERY", "The annotation query is invalid.") };
  }
  if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The annotation cursor is invalid.") };
  let rows: AnnotationRow[] = [];
  {
    let query = session.client.from("personal_annotations")
      .select("id, kind, title, body, highlighted_text, resource_type, resource_id, source_reference, collection_id, origin, created_at, updated_at")
      .eq("owner_id", session.userId);
    if (kind !== "all") query = query.eq("kind", kind);
    if (resourceType !== "all") query = query.eq("resource_type", resourceType);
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
  const resourceGroups = new Map<KnowledgeResourceType, string[]>();
  for (const row of pageRows) resourceGroups.set(row.resource_type, [...(resourceGroups.get(row.resource_type) ?? []), row.resource_id]);
  const resources = new Map<string, KnowledgeResource>();
  for (const [resourceType, ids] of resourceGroups) {
    const resolved = await resolveKnowledgeResources(session, resourceType, ids);
    if (resolved.response || !resolved.byId) return { body: null, response: resolved.response };
    for (const resource of resolved.byId.values()) resources.set(`${resourceType}:${resource.id}`, resource);
  }
  const collections = new Map(collectionRows.map((row) => [row.id, row.name]));
  const annotations = pageRows.flatMap((row) => {
    const resource = resources.get(`${row.resource_type}:${row.resource_id}`);
    return resource ? [annotationDto(row, resource, row.collection_id ? collections.get(row.collection_id) ?? null : null)] : [];
  });
  return { body: { data: { annotations, collections: collectionRows.map(({ id, name }) => ({ id, name })), capabilities: { createNote: true, createHighlight: true, associateCollection: true } }, page: { nextCursor } }, response: null };
}

export async function findAnnotationResources(session: KnowledgeSession, requestUrl: string) {
  const params = new URL(requestUrl).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const type = params.get("type");
  const id = params.get("id");
  const cursorString = params.get("cursor");
  if (q.length > 200 || !["article", "research", "document", "topic"].includes(type ?? "") || (id && !/^[0-9a-f-]{36}$/i.test(id))) {
    return { body: null, response: error(400, "INVALID_RESOURCE_QUERY", "The resource query is invalid.") };
  }
  if (cursorString && cursorString.length > 512) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
  const typeOptions = ["article", "research", "document", "topic"] as const;
  if (!typeOptions.includes(type as typeof typeOptions[number])) return { body: null, response: error(400, "INVALID_RESOURCE_QUERY", "The resource query is invalid.") };
  const resourceType = type as KnowledgeResourceType;
  let rows: Array<{ id: string; title: string }> = [];
  let field = "title";
  if (resourceType === "document") {
    field = "original_filename";
    const cursor = parseCursor(cursorString, "title", [field]);
    if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
    let query = session.client.from("storage_assets").select("id, original_filename")
      .eq("owner_id", session.userId).eq("kind", "document").eq("status", "ready");
    if (id) query = query.eq("id", id);
    if (q) query = query.ilike(field, `%${escapeFilter(q)}%`);
    query = applyCursor(query, cursor ?? null, "title").order(field, { ascending: true }).order("id", { ascending: true }).limit(pageSize + 1);
    const result = await query;
    if (result.error) return { body: null, response: error(503, "RESOURCE_READ_FAILED", "Authorized documents could not be searched.") };
    rows = ((result.data ?? []) as Array<{ id: string; original_filename: string }>).map(({ id, original_filename }) => ({ id, title: original_filename }));
  } else if (resourceType === "article" || resourceType === "topic") {
    const table = resourceType === "article" ? "content_articles" : "content_topics";
    field = resourceType === "article" ? "title" : "name";
    const cursor = parseCursor(cursorString, "title", [field]);
    if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
    let query = session.client.from(table).select(resourceType === "article" ? "id,title" : "id,name");
    if (resourceType === "article") query = query.gt("expires_at", new Date().toISOString());
    if (id) query = query.eq("id", id);
    if (q) query = query.ilike(field, `%${escapeFilter(q)}%`);
    query = applyCursor(query, cursor ?? null, "title").order(field, { ascending: true }).order("id", { ascending: true }).limit(pageSize + 1);
    const result = await query;
    if (result.error) return { body: null, response: error(503, "RESOURCE_READ_FAILED", `Authorized ${resourceType}s could not be searched.`) };
    rows = (result.data ?? []).map((row: Record<string, string>) => ({ id: row.id!, title: resourceType === "article" ? row.title! : row.name! }));
  } else {
    const result = await session.client.from("ai_feature_workflows").select("id,input,created_at")
      .eq("owner_id", session.userId).eq("feature", "research").in("status", ["completed", "completed_with_limitations"])
      .order("created_at", { ascending: false }).limit(500);
    if (result.error) return { body: null, response: error(503, "RESOURCE_READ_FAILED", "Authorized research reports could not be searched.") };
    rows = ((result.data ?? []) as Array<{ id: string; input: unknown }>).flatMap((row) => {
      const input = row.input && typeof row.input === "object" ? row.input as Record<string, unknown> : {};
      const title = typeof input.question === "string" ? input.question.trim() : "";
      return title && (!id || row.id === id) && (!q || title.toLocaleLowerCase().includes(q.toLocaleLowerCase())) ? [{ id: row.id, title }] : [];
    }).sort((left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
  }
  let returned: Array<{ id: string; title: string }>;
  let nextCursor: string | null;
  if (resourceType === "research") {
    const offset = parseOffsetCursor(cursorString);
    if (offset === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
    const pageRows = rows.slice(offset, offset + pageSize + 1);
    returned = pageRows.slice(0, pageSize);
    nextCursor = pageRows.length > pageSize && returned.length ? makeOffsetCursor(offset + pageSize) : null;
  } else {
    const cursor = parseCursor(cursorString, "title", [field]);
    if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The resource cursor is invalid.") };
    returned = rows.slice(0, pageSize);
    nextCursor = rows.length > pageSize && returned.length ? makeCursor("title", field, returned.at(-1)!.title, returned.at(-1)!.id) : null;
  }
  return { body: { data: returned.map((row) => ({ id: row.id, type: resourceType, title: row.title })), page: { nextCursor } }, response: null };
}

function parseOffsetCursor(cursor: string | null) {
  if (!cursor) return 0;
  const offset = Number(Buffer.from(cursor, "base64url").toString("utf8"));
  return Number.isSafeInteger(offset) && offset >= 0 && offset <= 500 ? offset : undefined;
}

function makeOffsetCursor(offset: number) { return Buffer.from(String(offset)).toString("base64url"); }
