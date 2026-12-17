import {
  applyCursor,
  collectionsFor,
  makeCursor,
  pageSize,
  parseCursor,
  readyDocuments,
  type KnowledgeSession,
  type SavedRow,
  type CollectionRow,
  error,
} from "./server";

type LibrarySort = "recent" | "oldest" | "title";

function escapedLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

function collectionWithCount(row: CollectionRow, itemCount: number) {
  return { id: row.id, name: row.name, itemCount, updatedAt: row.updated_at, actions: { rename: true } };
}

export async function collectionDtoFor(session: KnowledgeSession, id: string) {
  const { data, error: queryError } = await session.client.from("personal_collections")
    .select("id, name, updated_at").eq("owner_id", session.userId).eq("id", id).maybeSingle();
  if (queryError) return { collection: null, response: error(503, "LIBRARY_READ_FAILED", "The collection could not be loaded.") };
  if (!data) return { collection: null, response: error(404, "COLLECTION_NOT_FOUND", "Collection was not found.") };
  const countResult = await session.client.from("personal_saved_items").select("id", { count: "exact", head: true })
    .eq("owner_id", session.userId).eq("collection_id", id);
  if (countResult.error) return { collection: null, response: error(503, "LIBRARY_READ_FAILED", "The collection could not be loaded.") };
  return { collection: collectionWithCount(data as CollectionRow, countResult.count ?? 0), response: null };
}

export async function listLibrary(session: KnowledgeSession, requestUrl: string, forcedCollectionId?: string) {
  const params = new URL(requestUrl).searchParams;
  const queryText = params.get("q")?.trim() ?? "";
  const type = params.get("type") ?? "all";
  const sort = (params.get("sort") ?? "recent") as LibrarySort;
  const collectionId = forcedCollectionId ?? params.get("collectionId");
  const cursorString = params.get("cursor");
  if (queryText.length > 200 || !["all", "article", "research", "document", "topic"].includes(type)
    || !["recent", "oldest", "title"].includes(sort)
    || (collectionId && collectionId !== "none" && !/^[0-9a-f-]{36}$/i.test(collectionId))) {
    return { body: null, response: error(400, "INVALID_LIBRARY_QUERY", "The library query is invalid.") };
  }
  if (type !== "all" && type !== "document") return { body: null, response: error(422, "RESOURCE_TYPE_UNAVAILABLE", "Only processed private documents are currently available in the library.") };
  const field = sort === "title" ? "resource_title" : "saved_at";
  const cursor = parseCursor(cursorString, sort, [field]);
  if (cursor === undefined) return { body: null, response: error(400, "INVALID_CURSOR", "The library cursor is invalid.") };

  let rows: SavedRow[] = [];
  if (type === "all" || type === "document") {
    let query = session.client.from("personal_saved_items")
      .select("id, owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id, tags, saved_at")
      .eq("owner_id", session.userId);
    if (collectionId === "none") query = query.is("collection_id", null);
    else if (collectionId) query = query.eq("collection_id", collectionId);
    if (queryText) query = query.ilike("resource_title", `%${escapedLike(queryText)}%`);
    query = applyCursor(query, cursor ?? null, sort);
    query = query.order(field, { ascending: sort !== "recent" }).order("id", { ascending: sort !== "recent" }).limit(pageSize + 1);
    const result = await query;
    if (result.error) return { body: null, response: error(503, "LIBRARY_READ_FAILED", "Saved resources could not be loaded.") };
    rows = (result.data ?? []) as SavedRow[];
  }

  const { rows: collectionRows, response: collectionError } = await collectionsFor(session);
  if (collectionError || !collectionRows) return { body: null, response: collectionError };
  const returned = rows.slice(0, pageSize);
  const nextCursor = rows.length > pageSize && returned.length
    ? makeCursor(sort, field, field === "resource_title" ? returned.at(-1)!.resource_title : returned.at(-1)!.saved_at, returned.at(-1)!.id)
    : null;
  const collectionNames = new Map(collectionRows.map((row) => [row.id, row.name]));
  const items = returned.map((row) => ({
    id: row.id,
    resourceType: "document" as const,
    resourceId: row.resource_id,
    title: row.resource_title,
    description: null,
    sourceName: null,
    tags: row.tags ?? [],
    savedAt: row.saved_at,
    collectionId: row.collection_id,
    collectionName: row.collection_id ? collectionNames.get(row.collection_id) ?? null : null,
    actions: { move: true, remove: true },
  }));
  return { body: { data: { items, collections: collectionRows, capabilities: { createCollection: true } }, page: { nextCursor } }, response: null };
}

export async function saveDocument(session: KnowledgeSession, resourceType: unknown, resourceId: unknown) {
  if (resourceType !== "document") return { item: null, response: error(422, "RESOURCE_TYPE_UNAVAILABLE", "Only processed private documents can currently be saved.") };
  if (typeof resourceId !== "string" || !/^[0-9a-f-]{36}$/i.test(resourceId)) return { item: null, response: error(400, "INVALID_RESOURCE", "The selected document is invalid.") };
  const { byId, response: documentError } = await readyDocuments(session, [resourceId]);
  if (documentError || !byId) return { item: null, response: documentError };
  const document = byId.get(resourceId);
  if (!document) return { item: null, response: error(404, "RESOURCE_NOT_FOUND", "The selected document is unavailable.") };
  const result = await session.client.from("personal_saved_items").insert({
    owner_id: session.userId,
    workspace_id: document.workspaceId,
    resource_type: "document",
    resource_id: resourceId,
    resource_title: document.title,
  }).select("id, owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id, tags, saved_at").single();
  if (result.error?.code === "23505") return { item: null, response: error(409, "RESOURCE_ALREADY_SAVED", "This document is already in your library.") };
  if (result.error || !result.data) return { item: null, response: error(503, "LIBRARY_WRITE_FAILED", "The document could not be saved.") };
  return { item: savedItemDto(result.data as SavedRow, null), response: null };
}

export async function savedItemDtoFor(session: KnowledgeSession, row: SavedRow) {
  const { byId, response } = await readyDocuments(session, [row.resource_id]);
  if (response || !byId) return { item: null, response };
  const document = byId.get(row.resource_id);
  if (!document) return { item: null, response: error(404, "SAVED_ITEM_NOT_FOUND", "Saved resource was not found.") };
  let collectionName: string | null = null;
  if (row.collection_id) {
    const collection = await session.client.from("personal_collections").select("name").eq("owner_id", session.userId).eq("id", row.collection_id).maybeSingle();
    if (collection.error) return { item: null, response: error(503, "LIBRARY_READ_FAILED", "The saved resource could not be loaded.") };
    collectionName = collection.data?.name ?? null;
  }
  return { item: savedItemDto(row, collectionName, document.title), response: null };
}

function savedItemDto(row: SavedRow, collectionName: string | null, title = row.resource_title) {
  return {
    id: row.id,
    resourceType: "document" as const,
    resourceId: row.resource_id,
    title,
    description: null,
    sourceName: null,
    tags: row.tags ?? [],
    savedAt: row.saved_at,
    collectionId: row.collection_id,
    collectionName,
    actions: { move: true, remove: true },
  };
}

export function collectionDto(row: CollectionRow) {
  return { id: row.id, name: row.name, itemCount: 0, updatedAt: row.updated_at, actions: { rename: true } };
}
