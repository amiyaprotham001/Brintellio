import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { ProjectDetailView } from "./project-detail";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "legacy"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

let currentProject: Record<string, unknown>;

function detailResponse() {
  return { data: { project: {
    ...currentProject,
    createdAt: "2026-10-01T10:00:00Z",
    relatedResearch: [{ id: "research-1", title: "Coastal resilience review", status: "completed" }],
    relatedDocuments: [{ id: "document-1", title: "Regional report", status: "ready" }],
    savedResources: [{ id: "save-1", resourceType: "document", resourceId: "document-1", title: "Regional report", savedAt: "2026-10-15T11:00:00Z" }],
    activity: [{ id: "event-1", occurredAt: "2026-11-01T09:30:00Z", message: "Research linked to project." }],
  } } };
}

describe("Project detail", () => {
  afterEach(() => { currentProject = {}; });

  it("loads project detail in one owner-checked request and displays returned resources", async () => {
    currentProject = { id: "project-1", name: "Climate research", description: "Study regional adaptation.", updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } };
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/workspaces/personal-1/projects/project-1") return httpResponse(detailResponse());
      return httpResponse({}, 404);
    });
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);

    expect(await screen.findAllByRole("heading", { name: "Climate research" })).toHaveLength(2);
    expect(screen.getByRole("region", { name: "Related research" }).textContent).toContain("Coastal resilience review");
    expect(screen.getByRole("region", { name: "Related documents" }).textContent).toContain("Regional report");
    expect(screen.getByRole("region", { name: "Saved resources" }).querySelector("a")?.getAttribute("href")).toBe("/app/documents/document-1");
    expect(screen.getByRole("region", { name: "Project activity" }).textContent).toContain("Research linked to project.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/workspaces/personal-1/projects/project-1")).toBe(true);
    expect(fetchMock.mock.calls[0][1]?.cache).toBe("no-store");
  });

  it.each([
    { id: "research-1", href: "/app/research?taskId=research-1" },
    { id: "task /?&%#", href: "/app/research?taskId=task%20%2F%3F%26%25%23" },
    { id: "x".repeat(201), href: null },
  ])("links saved research only for navigable task IDs: $href", async ({ id, href }) => {
    currentProject = { id: "project-1", name: "Climate research", actions: { edit: true, delete: true } };
    const response = detailResponse();
    response.data.project.savedResources = [{ id: "save-1", resourceType: "research", resourceId: id, title: "Saved research", savedAt: "2026-10-15T11:00:00Z" }];
    installFetch(async () => httpResponse(response));
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);

    const resources = within(await screen.findByRole("region", { name: "Saved resources" }));
    expect(resources.getByText("Saved research")).toBeDefined();
    if (href) expect(resources.getByRole("link", { name: "Saved research" }).getAttribute("href")).toBe(href);
    else expect(resources.queryByRole("link", { name: "Saved research" })).toBeNull();
  });

  it("rejects a malformed saved-resource ID without rendering a broken link", async () => {
    currentProject = { id: "project-1", name: "Climate research", actions: { edit: true, delete: true } };
    const response = detailResponse();
    response.data.project.savedResources = [{ id: "save-1", resourceType: "research", resourceId: "\ud800", title: "Malformed research", savedAt: "2026-10-15T11:00:00Z" }];
    installFetch(async () => httpResponse(response));
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Malformed research" })).toBeNull();
  });

  it("edits the project only after a matching backend response", async () => {
    const user = userEvent.setup();
    currentProject = { id: "project-1", name: "Climate research", description: "Study regional adaptation.", updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/workspaces/personal-1/projects/project-1" && init?.method === "PATCH") {
        currentProject = { ...currentProject, ...JSON.parse(String(init.body)) };
        return httpResponse({ data: { project: { id: "project-1", name: currentProject.name, description: currentProject.description, updatedAt: "2026-11-02T09:30:00Z", actions: { edit: true, delete: true } } } });
      }
      if (String(input) === "/api/v1/workspaces/personal-1/projects/project-1") return httpResponse(detailResponse());
      return httpResponse({}, 404);
    });
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);

    await user.click(await screen.findByRole("button", { name: "Edit project" }));
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
    await user.clear(screen.getByRole("textbox", { name: "Project name" }));
    await user.type(screen.getByRole("textbox", { name: "Project name" }), "Updated research");
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(false);
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findAllByRole("heading", { name: "Updated research" })).toHaveLength(2);
    expect((await screen.findByRole("status")).textContent).toContain("Project changes saved and confirmed");
    const patch = fetchMock.mock.calls.find(([input, init]) => input === "/api/v1/workspaces/personal-1/projects/project-1" && init?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ name: "Updated research", description: "Study regional adaptation." });
  });

  it("requires confirmation and backend success before marking a project deleted", async () => {
    const user = userEvent.setup();
    currentProject = { id: "project-1", name: "Climate research", description: "Study regional adaptation.", updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/workspaces/personal-1/projects/project-1" && init?.method === "DELETE") return httpResponse(null, 204);
      if (String(input) === "/api/v1/workspaces/personal-1/projects/project-1") return httpResponse(detailResponse());
      return httpResponse({}, 404);
    });
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);

    await user.click(await screen.findByRole("button", { name: "Delete project" }));
    expect(screen.getByRole("dialog").textContent).toContain("requests removal of the project");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete project" }));

    expect(await screen.findByRole("heading", { name: "Project deleted" })).toBeDefined();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("does not reveal a project that is not in the personal workspace", async () => {
    installFetch(async () => httpResponse({}, 404));
    render(<ProjectDetailView workspaceId="personal-1" projectId="other-project" />);

    expect((await screen.findByRole("alert")).textContent).toContain("not available in your personal workspace");
    expect(screen.queryByRole("heading", { name: "Climate research" })).toBeNull();
  });

  it("disables project actions after an unconfirmed mocked deletion until reload", async () => {
    const user = userEvent.setup();
    currentProject = { id: "project-1", name: "Climate research", description: null, actions: { edit: true, delete: true } };
    installFetch(async (_input, init) => init?.method === "DELETE" ? httpResponse({}, 503) : httpResponse(detailResponse()));
    render(<ProjectDetailView workspaceId="personal-1" projectId="project-1" />);
    await user.click(await screen.findByRole("button", { name: "Delete project" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete project" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.queryByRole("heading", { name: "Project deleted" })).toBeNull();
    expect((screen.getByRole("button", { name: "Delete project" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Edit project" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Reload project" }));
    expect((await screen.findByRole("button", { name: "Delete project" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
