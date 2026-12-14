import { describe, expect, it, vi } from "vitest";
import { GET as getPersonalWorkspace } from "./personal/route";
import { POST as createProject } from "./[workspaceId]/projects/route";
import { PATCH as updateProject, DELETE as deleteProject } from "./[workspaceId]/projects/[projectId]/route";
import { personalWorkspaceResponseSchema, projectCreateRequestSchema, projectMutationResponseSchema } from "@/lib/workspace/contracts";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));

type DbResult = { data: unknown; error: { message: string } | null };
type QueryHandler = (table: string, operation: string, filters: [string, unknown][], values?: unknown) => DbResult;

class QueryMock implements PromiseLike<DbResult> {
  private operation = "select";
  private filters: [string, unknown][] = [];
  private values: unknown;

  constructor(private table: string, private resolveQuery: QueryHandler) {}
  select() { return this; }
  eq(field: string, value: unknown) { this.filters.push([field, value]); return this; }
  order() { return this; }
  insert(values: unknown) { this.operation = "insert"; this.values = values; return this; }
  update(values: unknown) { this.operation = "update"; this.values = values; return this; }
  delete() { this.operation = "delete"; return this; }
  maybeSingle() { return Promise.resolve(this.resolveQuery(this.table, this.operation, this.filters, this.values)); }
  single() { return Promise.resolve(this.resolveQuery(this.table, this.operation, this.filters, this.values)); }
  then<TResult1 = DbResult, TResult2 = never>(onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) {
    return Promise.resolve(this.resolveQuery(this.table, this.operation, this.filters, this.values)).then(onfulfilled, onrejected);
  }
}

const ownedWorkspace = { id: "workspace-1", name: "Personal workspace", description: null };
const insertedProject = { id: "project-1", name: "Ocean study", description: "Track research.", updated_at: "2026-11-01T00:00:00Z" };

function setupClient(resolveQuery: QueryHandler) {
  const client = {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "actor-1" } }, error: null }) },
    from: vi.fn((table: string) => new QueryMock(table, resolveQuery)),
  };
  mocks.createSupabaseServerClient.mockResolvedValue(client);
  return client;
}

function request(path: string, init?: RequestInit) {
  return new Request(`https://brintellio.test${path}`, { ...init, headers: { ...(init?.headers ?? {}), Origin: "https://brintellio.test" } });
}

describe("personal workspace project API", () => {
  it("local compatibility contract: implemented route responses satisfy the frontend DTOs", async () => {
    setupClient((table, operation) => {
      if (table === "personal_workspaces") return { data: ownedWorkspace, error: null };
      if (table === "projects" && operation === "select") return { data: [insertedProject], error: null };
      if (table === "projects" && operation === "insert") return { data: insertedProject, error: null };
      return { data: null, error: null };
    });
    const personalResponse = await getPersonalWorkspace();
    expect(personalResponse.status).toBe(200);
    const personal = personalWorkspaceResponseSchema.parse(await personalResponse.json());
    expect(personal.id).toBe("workspace-1");
    expect(personal.projects[0].id).toBe("project-1");

    const body = projectCreateRequestSchema.parse({ name: "Ocean study", description: "Track research." });
    const createResponse = await createProject(request("/api/v1/workspaces/workspace-1/projects", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }), { params: Promise.resolve({ workspaceId: "workspace-1" }) });
    expect(createResponse.status).toBe(201);
    expect(projectMutationResponseSchema.parse(await createResponse.json())).toMatchObject({ id: "project-1", name: "Ocean study" });
  });

  it("reads only the authenticated actor's personal workspace and projects", async () => {
    const client = setupClient((table, operation, filters) => {
      if (table === "personal_workspaces" && operation === "select") {
        expect(filters).toEqual([["owner_id", "actor-1"]]);
        return { data: ownedWorkspace, error: null };
      }
      if (table === "projects") {
        expect(filters).toContainEqual(["workspace_id", "workspace-1"]);
        return { data: [insertedProject], error: null };
      }
      return { data: null, error: null };
    });
    const response = await getPersonalWorkspace();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(body.data.workspace.type).toBe("personal");
    expect(body.data.projects[0].id).toBe("project-1");
    expect(client.from).toHaveBeenCalledWith("personal_workspaces");
    expect(client.from).toHaveBeenCalledWith("projects");
  });

  it("requires same-origin mutation and authenticated owner access before project creation", async () => {
    const resolveQuery = vi.fn((table: string) => table === "personal_workspaces" ? { data: ownedWorkspace, error: null } : { data: insertedProject, error: null });
    setupClient(resolveQuery);
    const routeContext = { params: Promise.resolve({ workspaceId: "workspace-1" }) };
    const requestBody = JSON.stringify({ name: "Ocean study", description: "Track research." });
    const foreignRequest = new Request("https://brintellio.test/api/v1/workspaces/workspace-1/projects", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.test" }, body: requestBody });
    const forbidden = await createProject(foreignRequest, routeContext);
    expect(forbidden.status).toBe(403);
    expect(resolveQuery).not.toHaveBeenCalled();

    const response = await createProject(request("/api/v1/workspaces/workspace-1/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: requestBody }), routeContext);
    expect(response.status).toBe(201);
    expect(resolveQuery).toHaveBeenCalledWith("personal_workspaces", "select", [["owner_id", "actor-1"], ["id", "workspace-1"]], undefined);
  });

  it("rejects client-supplied ownership fields instead of trusting them", async () => {
    const resolveQuery = vi.fn((table: string) => table === "personal_workspaces" ? { data: ownedWorkspace, error: null } : { data: insertedProject, error: null });
    setupClient(resolveQuery);
    const response = await createProject(request("/api/v1/workspaces/workspace-1/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Ocean study", owner_id: "another-actor" }),
    }), { params: Promise.resolve({ workspaceId: "workspace-1" }) });

    expect(response.status).toBe(400);
    expect(resolveQuery).not.toHaveBeenCalled();
  });

  it.each(["PATCH", "DELETE"] as const)("does not %s a project in another actor's workspace", async (method) => {
    const resolveQuery = vi.fn(() => ({ data: null, error: null }));
    const client = setupClient(resolveQuery);
    const path = "/api/v1/workspaces/another-workspace/projects/private-project";
    const init = method === "PATCH"
      ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Changed name" }) }
      : { method };
    const context = { params: Promise.resolve({ workspaceId: "another-workspace", projectId: "private-project" }) };
    const response = method === "PATCH"
      ? await updateProject(request(path, init), context)
      : await deleteProject(request(path, init), context);

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ error: { code: "WORKSPACE_NOT_FOUND" } });
    expect(resolveQuery).toHaveBeenCalledWith("personal_workspaces", "select", [["owner_id", "actor-1"], ["id", "another-workspace"]], undefined);
    expect(client.from).not.toHaveBeenCalledWith("projects");
  });
});
