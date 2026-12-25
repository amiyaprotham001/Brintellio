import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { PersonalWorkspace } from "./personal-workspace";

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

const project = { id: "project-1", name: "Climate research", description: "Study regional adaptation.", updatedAt: "2026-11-01T09:30:00Z", actions: { edit: true, delete: true } };
const workspace = { data: { workspace: { id: "personal-1", name: "My workspace", type: "personal", actions: { createProject: true } }, projects: [project], activity: [{ id: "activity-1", occurredAt: "2026-11-01T09:30:00Z", message: "Project updated." }] } };

describe("Personal workspace", () => {
  it("shows an unavailable state without inventing workspace or collaboration data", async () => {
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<PersonalWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain("personal workspace is not available");
    expect(screen.queryByRole("button", { name: "Create project" })).toBeNull();
    expect(screen.queryByText(/team member/i)).toBeNull();
    const getRequest = fetchMock.mock.calls[0][1];
    expect(new Headers(getRequest?.headers).get("Accept")).toBe("application/json");
    expect(getRequest?.credentials).toBe("same-origin");
    expect(getRequest?.cache).toBe("no-store");
  });

  it("validates and creates a project only after personal-workspace service confirmation", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/workspaces/personal") return httpResponse(workspace);
      if (String(input) === "/api/v1/workspaces/personal-1/projects" && init?.method === "POST") return httpResponse({ data: { project: { ...project, id: "project-new", name: "Water policy" } } }, 201);
      return httpResponse({}, 404);
    });
    render(<PersonalWorkspace />);

    const card = await screen.findByRole("article");
    expect(within(card).getByRole("link", { name: "Climate research" }).getAttribute("href")).toBe("/app/workspace/projects/project-1?workspaceId=personal-1");
    expect(screen.getByRole("region", { name: "Workspace activity" }).textContent).toContain("Project updated.");
    await user.click(screen.getByRole("button", { name: "Create project" }));
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter a project name");
    expect(screen.getByRole("textbox", { name: "Project name" }).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Project name" }).getAttribute("aria-describedby")?.split(" ")).toContain(screen.getByRole("alert").id);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    await user.type(screen.getByRole("textbox", { name: "Project name" }), "Water policy");
    await user.type(screen.getByRole("textbox", { name: "Project description" }), "Track official proposals.");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(await screen.findByRole("link", { name: "Water policy" })).toBeDefined();
    expect((await screen.findByRole("status")).textContent).toContain("Project created and confirmed");
    const post = fetchMock.mock.calls.find(([input, init]) => input === "/api/v1/workspaces/personal-1/projects" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ name: "Water policy", description: "Track official proposals." });
  });

  it("shows the returned empty project state and respects read-only capability", async () => {
    const readonlyWorkspace = { data: { ...workspace.data, workspace: { ...workspace.data.workspace, actions: { createProject: false } }, projects: [] } };
    installFetch(async () => httpResponse(readonlyWorkspace));
    render(<PersonalWorkspace />);

    expect(await screen.findByText("No projects in your personal workspace")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Create project" })).toBeNull();
  });

  it("distinguishes authorization failure from an empty workspace", async () => {
    installFetch(async () => httpResponse({}, 403));
    render(<PersonalWorkspace />);
    expect((await screen.findByRole("alert")).textContent).toContain("not authorized");
    expect(screen.queryByText("No projects in your personal workspace")).toBeNull();
  });

  it("requires a mocked workspace refresh before creating again after an unconfirmed response", async () => {
    const user = userEvent.setup();
    installFetch(async (_input, init) => init?.method === "POST" ? httpResponse({}, 503) : httpResponse(workspace));
    render(<PersonalWorkspace />);
    await user.click(await screen.findByRole("button", { name: "Create project" }));
    await user.type(screen.getByRole("textbox", { name: "Project name" }), "Unconfirmed project");
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.queryByText(/Project created and confirmed/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Refresh the workspace");
    await user.click(screen.getByRole("button", { name: "Refresh workspace" }));
    expect((await screen.findByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
