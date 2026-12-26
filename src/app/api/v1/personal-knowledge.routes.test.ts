import { describe, expect, it, vi } from "vitest";
import { GET as getLibrary, POST as createCollection } from "./library/route";
import { GET as getCollection } from "./library/collections/[collectionId]/route";
import { POST as saveItem } from "./library/saved-items/route";
import { PATCH as moveSavedItem, DELETE as removeSavedItem } from "./library/saved-items/[savedItemId]/route";
import { POST as createAnnotation, GET as getAnnotations } from "./annotations/route";
import { PATCH as editAnnotation, DELETE as deleteAnnotation } from "./annotations/[annotationId]/route";
import { GET as findAnnotationResources } from "./annotations/resources/route";
import { GET as searchDocuments } from "./search/route";
import { parsePersonalLibrary, parseLibraryCollectionDetail, parseLibrarySavedItem } from "@/lib/library/contracts";
import { parseAnnotationLibrary, parseAnnotationMutation, parseAnnotationResourceResults } from "@/lib/annotations/contracts";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const assetId = "30000000-0000-4000-8000-000000000003";
const collectionId = "40000000-0000-4000-8000-000000000004";
const annotationId = "50000000-0000-4000-8000-000000000005";
const savedItemId = "60000000-0000-4000-8000-000000000006";
const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));

type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number };
type Resolver = (table: string, operation: string, filters: [string, unknown][], values?: unknown, options?: unknown) => Result;

class QueryMock implements PromiseLike<Result> {
  private operation = "select";
  private filters: [string, unknown][] = [];
  private values: unknown;
  private selectOptions: unknown;
  constructor(private readonly table: string, private readonly resolve: Resolver) {}
  select(_columns?: string, options?: unknown) { this.selectOptions = options; return this; }
  insert(values: unknown) { this.operation = "insert"; this.values = values; return this; }
  update(values: unknown) { this.operation = "update"; this.values = values; return this; }
  delete() { this.operation = "delete"; return this; }
  eq(field: string, value: unknown) { this.filters.push([field, value]); return this; }
  gt(field: string, value: unknown) { this.filters.push([`${field}.gt`, value]); return this; }
  is(field: string, value: unknown) { this.filters.push([field, value]); return this; }
  in(field: string, value: unknown) { this.filters.push([field, value]); return this; }
  ilike(field: string, value: unknown) { this.filters.push([field, value]); return this; }
  or(value: string) { this.filters.push(["or", value]); return this; }
  order() { return this; }
  limit() { return this; }
  range() { return this; }
  maybeSingle() { return Promise.resolve(this.value()); }
  single() { return Promise.resolve(this.value()); }
  then<TResult1 = Result, TResult2 = never>(onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) {
    return Promise.resolve(this.value()).then(onfulfilled, onrejected);
  }
  private value() { return this.resolve(this.table, this.operation, this.filters, this.values, this.selectOptions); }
}

function setup(resolve: Resolver) {
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: ownerId } }, error: null }) },
    from: vi.fn((table: string) => new QueryMock(table, resolve)),
    rpc: vi.fn(async (name: string, args: unknown): Promise<Result> => {
      void name;
      void args;
      return { data: [], error: null };
    }),
  };
  mocks.createSupabaseServerClient.mockResolvedValue(client);
  return client;
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://brintellio.test${path}`, {
    ...init,
    headers: { ...(init?.headers ?? {}), Origin: "https://brintellio.test" },
  });
}

describe("personal knowledge APIs", () => {
  it("returns a real empty library and collection detail using the frontend DTO contract", async () => {
    setup((table, operation, _filters, _values, options) => {
      void _filters;
      void _values;
      if (table === "personal_saved_items" && options && (options as { head?: boolean }).head) return { data: null, error: null, count: 0 };
      if (table === "personal_saved_items" && operation === "select") return { data: [], error: null };
      if (table === "personal_collections" && operation === "select") return { data: [], error: null };
      return { data: null, error: null };
    });
    const response = await getLibrary(new Request("https://brintellio.test/api/v1/library"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(parsePersonalLibrary(await response.json())).toMatchObject({ items: [], collections: [], capabilities: { createCollection: true }, nextCursor: null });

    setup((table, operation, filters) => {
      if (table === "personal_collections" && operation === "select" && filters.some(([key, value]) => key === "id" && value === collectionId)) {
        return { data: { id: collectionId, name: "Reading", updated_at: "2026-12-16T00:00:00.000Z" }, error: null };
      }
      if (table === "personal_saved_items") return { data: [], error: null, count: 0 };
      if (table === "personal_collections") return { data: [{ id: collectionId, name: "Reading", updated_at: "2026-12-16T00:00:00.000Z" }], error: null };
      return { data: null, error: null };
    });
    const detail = await getCollection(new Request(`https://brintellio.test/api/v1/library/collections/${collectionId}`), { params: Promise.resolve({ collectionId }) });
    expect(parseLibraryCollectionDetail(await detail.json(), collectionId)).toMatchObject({
      collection: { id: collectionId, name: "Reading", itemCount: 0 }, items: [], nextCursor: null,
    });
  });

  it("creates a persisted collection and verifies article ownership before saving", async () => {
    const inserted = { id: collectionId, name: "Reading", updated_at: "2026-12-16T00:00:00.000Z" };
    const client = setup((table, operation, _filters, values) => {
      void _filters;
      if (table === "personal_collections" && operation === "insert") {
        expect(values).toMatchObject({ owner_id: ownerId, name: "Reading" });
        return { data: inserted, error: null };
      }
      return { data: null, error: null };
    });
    const created = await createCollection(request("/api/v1/library/collections", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Reading" }),
    }));
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("private, no-store");
    expect(await created.json()).toMatchObject({ data: { id: collectionId, name: "Reading", itemCount: 0 } });
    expect(client.from).toHaveBeenCalledWith("personal_collections");

    const articleId = "90000000-0000-4000-8000-000000000009";
    const unauthorizedClient = setup((table) => table === "personal_workspaces"
      ? { data: { id: workspaceId }, error: null }
      : { data: [], error: null });
    const unavailable = await saveItem(request("/api/v1/library/saved-items", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: "article", resourceId: articleId }),
    }));
    expect(unavailable.status).toBe(404);
    expect(await unavailable.json()).toMatchObject({ error: { code: "RESOURCE_NOT_FOUND" } });
    expect(unauthorizedClient.from).toHaveBeenCalledWith("content_articles");

    const unsupportedClient = setup(() => ({ data: null, error: null }));
    const unsupported = await saveItem(request("/api/v1/library/saved-items", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: "video", resourceId: "90000000-0000-4000-8000-000000000009" }),
    }));
    expect(unsupported.status).toBe(422);
    expect(await unsupported.json()).toMatchObject({ error: { code: "RESOURCE_TYPE_UNAVAILABLE" } });
    expect(unsupportedClient.from).not.toHaveBeenCalled();
  });

  it("saves only a ready owner document with the canonical resource name", async () => {
    const client = setup((table, operation) => {
      if (table === "storage_assets" && operation === "select") return { data: [{ id: assetId, workspace_id: workspaceId, original_filename: "report.pdf" }], error: null };
      if (table === "personal_saved_items" && operation === "insert") return {
        data: { id: savedItemId, owner_id: ownerId, workspace_id: workspaceId, resource_type: "document", resource_id: assetId, resource_title: "report.pdf", collection_id: null, tags: [], saved_at: "2026-12-16T00:00:00.000Z" }, error: null,
      };
      return { data: null, error: null };
    });
    const response = await saveItem(request("/api/v1/library/saved-items", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resourceType: "document", resourceId: assetId }),
    }));
    expect(response.status).toBe(201);
    expect(parseLibrarySavedItem(await response.json())).toMatchObject({ id: savedItemId, resourceType: "document", resourceId: assetId, title: "report.pdf" });
    expect(client.from).toHaveBeenCalledWith("storage_assets");
    expect(client.from).toHaveBeenCalledWith("personal_saved_items");
  });

  it.each([
    { type: "article", table: "content_articles", resource: { id: "70000000-0000-4000-8000-000000000007", title: "Transit report", excerpt: "A new route.", canonical_record: { publisher: "City Desk" } } },
    { type: "research", table: "ai_feature_workflows", resource: { id: "80000000-0000-4000-8000-000000000008", workspace_id: workspaceId, input: { question: "Transit impacts" }, result: { summary: "A completed report." } } },
    { type: "topic", table: "content_topics", resource: { id: "90000000-0000-4000-8000-000000000009", name: "Public Transport", description: "Transit coverage." } },
  ])("saves an authorized $type resource using its resource-specific title and workspace", async ({ type, table, resource }) => {
    setup((tableName, operation, _filters, values) => {
      if (tableName === "personal_workspaces") return { data: { id: workspaceId }, error: null };
      if (tableName === table && operation === "select") return { data: [resource], error: null };
      if (tableName === "personal_saved_items" && operation === "insert") {
        const row = values as Record<string, unknown>;
        return { data: { id: savedItemId, owner_id: ownerId, workspace_id: workspaceId, resource_type: type, resource_id: row.resource_id, resource_title: row.resource_title, collection_id: null, tags: [], saved_at: "2026-12-16T00:00:00.000Z" }, error: null };
      }
      return { data: [], error: null };
    });
    const response = await saveItem(request("/api/v1/library/saved-items", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resourceType: type, resourceId: resource.id }),
    }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ data: { resourceType: type, resourceId: resource.id } });
  });

  it("creates a document note and exposes only authorized resources", async () => {
    const createdRow = {
      id: annotationId, kind: "note", title: "Context", body: "Read this section carefully.", highlighted_text: null,
      resource_type: "document", resource_id: assetId, source_reference: null, collection_id: null, origin: "user",
      created_at: "2026-12-16T00:00:00.000Z", updated_at: "2026-12-16T00:00:00.000Z",
    };
    setup((table, operation) => {
      if (table === "storage_assets" && operation === "select") return { data: [{ id: assetId, workspace_id: workspaceId, original_filename: "report.pdf" }], error: null };
      if (table === "personal_annotations" && operation === "insert") return { data: createdRow, error: null };
      if (table === "storage_assets" && operation === "select") return { data: [{ id: assetId, original_filename: "report.pdf" }], error: null };
      return { data: [], error: null };
    });
    const saved = await createAnnotation(request("/api/v1/annotations", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "note", title: "Context", body: "Read this section carefully.", resource: { type: "document", id: assetId }, sourceReference: null, collectionId: null }),
    }));
    expect(saved.status).toBe(201);
    expect(parseAnnotationMutation(await saved.json())).toMatchObject({ id: annotationId, kind: "note", resource: { type: "document", id: assetId } });

    setup((table, operation) => table === "storage_assets" && operation === "select"
      ? { data: [{ id: assetId, original_filename: "report.pdf" }], error: null }
      : { data: [], error: null });
    const resources = await findAnnotationResources(new Request(`https://brintellio.test/api/v1/annotations/resources?q=report&type=document`));
    expect(parseAnnotationResourceResults(await resources.json())).toMatchObject({ resources: [{ id: assetId, type: "document", title: "report.pdf" }], nextCursor: null });

    const articleResources = await findAnnotationResources(new Request("https://brintellio.test/api/v1/annotations/resources?type=article"));
    expect(articleResources.status).toBe(200);
    expect(await articleResources.json()).toMatchObject({ data: [] });
  });

  it("lists persisted document and article annotations", async () => {
    setup((table, operation, _filters, _values, options) => {
      if (table === "personal_annotations" && operation === "select") return { data: [], error: null };
      if (table === "personal_collections" && operation === "select") return { data: [], error: null };
      if (table === "personal_saved_items" && options && (options as { head?: boolean }).head) return { data: null, error: null, count: 0 };
      return { data: [], error: null };
    });
    const empty = await getAnnotations(new Request("https://brintellio.test/api/v1/annotations"));
    expect(parseAnnotationLibrary(await empty.json())).toMatchObject({ items: [], nextCursor: null, capabilities: { createNote: true, createHighlight: true } });

    const unavailable = await getAnnotations(new Request("https://brintellio.test/api/v1/annotations?resourceType=article"));
    expect(unavailable.status).toBe(200);
    expect(await unavailable.json()).toMatchObject({ data: { annotations: [] } });
  });

  it("moves and removes saved resources only within the authenticated owner scope", async () => {
    const row = { id: savedItemId, owner_id: ownerId, workspace_id: workspaceId, resource_type: "document", resource_id: assetId, resource_title: "report.pdf", collection_id: collectionId, tags: [], saved_at: "2026-12-16T00:00:00.000Z" };
    const client = setup((table, operation, filters) => {
      if (table === "personal_collections") return { data: { id: collectionId }, error: null };
      if (table === "personal_saved_items" && operation === "update") return { data: row, error: null };
      if (table === "storage_assets") return { data: [{ id: assetId, workspace_id: workspaceId, original_filename: "report.pdf" }], error: null };
      if (table === "personal_saved_items" && operation === "delete" && filters.some(([field, value]) => field === "owner_id" && value === ownerId)) return { data: { id: savedItemId }, error: null };
      return { data: null, error: null };
    });
    const context = { params: Promise.resolve({ savedItemId }) };
    const moved = await moveSavedItem(request(`/api/v1/library/saved-items/${savedItemId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ collectionId }),
    }), context);
    expect(moved.status).toBe(200);
    expect(parseLibrarySavedItem(await moved.json())).toMatchObject({ id: savedItemId, collectionId });
    const removed = await removeSavedItem(request(`/api/v1/library/saved-items/${savedItemId}`, { method: "DELETE" }), context);
    expect(removed.status).toBe(204);
    expect(client.from).toHaveBeenCalledWith("personal_saved_items");
  });

  it("edits and deletes owner-scoped annotations and rejects cross-origin mutations", async () => {
    const row = {
      id: annotationId, kind: "note", title: "Updated", body: "Updated source note", highlighted_text: null,
      resource_type: "document", resource_id: assetId, source_reference: null, collection_id: null, origin: "user",
      created_at: "2026-12-16T00:00:00.000Z", updated_at: "2026-12-16T00:01:00.000Z",
    };
    const client = setup((table, operation, filters) => {
      if (table === "personal_annotations" && operation === "update" && filters.some(([field, value]) => field === "owner_id" && value === ownerId)) return { data: row, error: null };
      if (table === "personal_annotations" && operation === "delete" && filters.some(([field, value]) => field === "owner_id" && value === ownerId)) return { data: { id: annotationId }, error: null };
      if (table === "storage_assets") return { data: [{ id: assetId, workspace_id: workspaceId, original_filename: "report.pdf" }], error: null };
      return { data: null, error: null };
    });
    const context = { params: Promise.resolve({ annotationId }) };
    const foreign = new Request(`https://brintellio.test/api/v1/annotations/${annotationId}`, {
      method: "PATCH", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body: JSON.stringify({ body: "do not save" }),
    });
    expect((await editAnnotation(foreign, context)).status).toBe(403);
    expect(client.from).not.toHaveBeenCalled();

    const edited = await editAnnotation(request(`/api/v1/annotations/${annotationId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "Updated", body: "Updated source note" }),
    }), context);
    expect(edited.status).toBe(200);
    expect(parseAnnotationMutation(await edited.json())).toMatchObject({ id: annotationId, title: "Updated", body: "Updated source note" });
    const removed = await deleteAnnotation(request(`/api/v1/annotations/${annotationId}`, { method: "DELETE" }), context);
    expect(removed.status).toBe(204);
  });

  it("searches only authorized document evidence and returns explicit incomplete coverage", async () => {
    vi.stubEnv("DOCUMENT_SEARCH_ENABLED", "true");
    const client = setup(() => ({ data: null, error: null }));
    client.rpc.mockResolvedValue({ data: [{ asset_id: assetId, title: "report.pdf", snippet: "...<b>evidence</b>...", matched_at: "2026-12-16T00:00:00.000Z" }], error: null });
    const response = await searchDocuments(new Request("https://brintellio.test/api/v1/search?q=evidence"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: [{ id: assetId, type: "document", title: "report.pdf" }],
      meta: { completeness: "partial", availableTypes: ["document"], unavailableTypes: ["article", "research", "topic"] },
    });
    expect(client.rpc).toHaveBeenCalledWith("search_owned_documents", expect.objectContaining({ p_query: "evidence", p_limit: 51 }));
    vi.unstubAllEnvs();
  });

  it("reports document search unavailable until its extraction workers are enabled", async () => {
    vi.stubEnv("DOCUMENT_SEARCH_ENABLED", "false");
    const client = setup(() => ({ data: null, error: null }));
    const response = await searchDocuments(new Request("https://brintellio.test/api/v1/search?q=evidence"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "SEARCH_UNAVAILABLE" } });
    expect(client.rpc).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
