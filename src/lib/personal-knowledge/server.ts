import { requireWorkspaceSession, safeError } from "@/lib/workspace/server";
export { requireWorkspaceSession } from "@/lib/workspace/server";

const PAGE_SIZE = 50;

export type KnowledgeSession = NonNullable<Awaited<ReturnType<typeof requireWorkspaceSession>>["session"]>;
export type CollectionRow = { id: string; name: string; updated_at: string };
export type SavedRow = { id: string; owner_id: string; workspace_id: string; resource_type: string; resource_id: string; resource_title: string; collection_id: string | null; tags: string[]; saved_at: string };
export type KnowledgeResourceType = "article" | "research" | "document" | "topic";
export type KnowledgeResource = { id: string; type: KnowledgeResourceType; title: string; description: string | null; sourceName: string | null; workspaceId: string };
export type AnnotationRow = { id: string; kind: "note" | "highlight"; title: string | null; body: string; highlighted_text: string | null; resource_type: KnowledgeResourceType; resource_id: string; source_reference: Record<string, unknown> | null; collection_id: string | null; origin: "user"; created_at: string; updated_at: string };

export const pageSize = PAGE_SIZE;

export function error(status: number, code: string, message: string) {
  return safeError(status, code, message);
}

export function invalidJson() {
  return safeError(400, "INVALID_JSON", "Request body must be valid JSON.");
}

export function canMutate(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export function parseCursor(cursor: string | null, sort: string, fields: readonly string[]) {
  if (!cursor) return null;
  if (cursor.length > 512) return undefined;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<string, unknown>;
    if (value.v !== 1 || value.sort !== sort || typeof value.field !== "string" || typeof value.key !== "string" || typeof value.id !== "string"
      || !/^[0-9a-f-]{36}$/i.test(value.id) || !fields.includes(value.field)) return undefined;
    if (["saved_at", "updated_at", "created_at"].includes(value.field) && !Number.isFinite(Date.parse(value.key))) return undefined;
    return { field: value.field, key: value.key, id: value.id };
  } catch { return undefined; }
}

export function makeCursor(sort: string, field: string, key: string, id: string) {
  return Buffer.from(JSON.stringify({ v: 1, sort, field, key, id })).toString("base64url");
}

export function applyCursor<T>(query: T, cursor: { field: string; key: string; id: string } | null, sort: "recent" | "oldest" | "title"): T {
  if (!cursor) return query;
  const builder = query as { or: (filter: string) => T };
  const field = cursor.field;
  const op = sort === "recent" ? "lt" : "gt";
  const textField = !["saved_at", "updated_at", "created_at"].includes(field);
  const value = textField ? `"${cursor.key.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"` : cursor.key;
  if (textField) return builder.or(`${field}.gt.${value},and(${field}.eq.${value},id.gt.${cursor.id})`);
  return builder.or(`${field}.${op}.${value},and(${field}.eq.${value},id.${op}.${cursor.id})`);
}

export async function collectionsFor(session: KnowledgeSession) {
  const { data, error: queryError } = await session.client
    .from("personal_collections")
    .select("id, name, updated_at")
    .eq("owner_id", session.userId)
    .order("name", { ascending: true })
    .limit(100);
  if (queryError) return { rows: null, response: safeError(503, "LIBRARY_READ_FAILED", "Personal collections could not be loaded.") };
  const rows = (data ?? []) as CollectionRow[];
  const countRows: { collectionId: string; count: number | null; error: unknown }[] = [];
  for (let start = 0; start < rows.length; start += 10) {
    const batch = rows.slice(start, start + 10);
    const results = await Promise.all(batch.map(async (collection) => {
      const result = await session.client.from("personal_saved_items").select("id", { count: "exact", head: true })
        .eq("owner_id", session.userId).eq("collection_id", collection.id);
      return { collectionId: collection.id, count: result.count, error: result.error };
    }));
    countRows.push(...results);
  }
  if (countRows.some((row) => row.error)) return { rows: null, response: safeError(503, "LIBRARY_READ_FAILED", "Personal collection counts could not be loaded.") };
  const counts = new Map(countRows.map((row) => [row.collectionId, row.count ?? 0]));
  return { rows: rows.map((row) => ({ id: row.id, name: row.name, itemCount: counts.get(row.id) ?? 0, updatedAt: row.updated_at, actions: { rename: true } })), response: null };
}

export async function readyDocuments(session: KnowledgeSession, ids: readonly string[]) {
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return { byId: new Map<string, { id: string; title: string; workspaceId: string }>(), response: null };
  const { data, error: queryError } = await session.client.from("storage_assets")
    .select("id, owner_id, workspace_id, original_filename, kind, status")
    .eq("owner_id", session.userId).eq("kind", "document").eq("status", "ready").in("id", uniqueIds);
  if (queryError) return { byId: null, response: safeError(503, "RESOURCE_READ_FAILED", "The selected resource could not be verified.") };
  const rows = (data ?? []) as { id: string; workspace_id: string; original_filename: string }[];
  return { byId: new Map(rows.map((row) => [row.id, { id: row.id, title: row.original_filename, workspaceId: row.workspace_id }])), response: null };
}

export async function resolveKnowledgeResources(session: KnowledgeSession, type: KnowledgeResourceType, ids: readonly string[]) {
  const uniqueIds = [...new Set(ids)];
  const byId = new Map<string, KnowledgeResource>();
  if (!uniqueIds.length) return { byId, response: null };

  if (type === "document") {
    const documents = await readyDocuments(session, uniqueIds);
    if (documents.response || !documents.byId) return { byId: null, response: documents.response };
    for (const item of documents.byId.values()) byId.set(item.id, { ...item, type, description: null, sourceName: null });
    return { byId, response: null };
  }

  const workspace = await session.client.from("personal_workspaces").select("id").eq("owner_id", session.userId).limit(1).maybeSingle();
  if (workspace.error || !workspace.data) return { byId: null, response: safeError(503, "RESOURCE_READ_FAILED", "The selected resource could not be verified.") };
  const workspaceId = workspace.data.id as string;

  if (type === "article") {
    const result = await session.client.from("content_articles").select("id,title,excerpt,canonical_record")
      .in("id", uniqueIds).gt("expires_at", new Date().toISOString());
    if (result.error) return { byId: null, response: safeError(503, "RESOURCE_READ_FAILED", "Authorized articles could not be loaded.") };
    for (const row of (result.data ?? []) as Array<{ id: string; title: string; excerpt: string | null; canonical_record: unknown }>) {
      const record = row.canonical_record && typeof row.canonical_record === "object" ? row.canonical_record as Record<string, unknown> : {};
      byId.set(row.id, { id: row.id, type, title: row.title, description: row.excerpt, sourceName: typeof record.publisher === "string" ? record.publisher : null, workspaceId });
    }
  } else if (type === "topic") {
    const result = await session.client.from("content_topics").select("id,name,description").in("id", uniqueIds);
    if (result.error) return { byId: null, response: safeError(503, "RESOURCE_READ_FAILED", "Authorized topics could not be loaded.") };
    for (const row of (result.data ?? []) as Array<{ id: string; name: string; description: string | null }>) {
      byId.set(row.id, { id: row.id, type, title: row.name, description: row.description, sourceName: null, workspaceId });
    }
  } else {
    const result = await session.client.from("ai_feature_workflows").select("id,workspace_id,input,result")
      .eq("owner_id", session.userId).eq("feature", "research").in("status", ["completed", "completed_with_limitations"]).in("id", uniqueIds);
    if (result.error) return { byId: null, response: safeError(503, "RESOURCE_READ_FAILED", "Authorized research reports could not be loaded.") };
    for (const row of (result.data ?? []) as Array<{ id: string; workspace_id: string; input: unknown; result: unknown }>) {
      const input = row.input && typeof row.input === "object" ? row.input as Record<string, unknown> : {};
      const output = row.result && typeof row.result === "object" ? row.result as Record<string, unknown> : {};
      const title = typeof input.question === "string" && input.question.trim() ? input.question.trim() : "Research report";
      const description = typeof output.summary === "string" ? output.summary : null;
      byId.set(row.id, { id: row.id, type, title, description, sourceName: null, workspaceId: row.workspace_id });
    }
  }
  return { byId, response: null };
}
