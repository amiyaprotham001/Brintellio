import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import OverviewPage from "./page";

const workspace = { data: { workspace: { id: "workspace-1", name: "Personal workspace", description: null, type: "personal", actions: { createProject: true } }, projects: [] } };
const emptyResponses: Record<string, unknown> = {
  "/api/v1/workspaces/personal": workspace,
  "/api/v1/discover?sort=recent": { data: [], page: { nextCursor: null } },
  "/api/v1/research": { data: [], page: { nextCursor: null } },
  "/api/v1/documents?": { data: [], page: { nextCursor: null } },
  "/api/v1/audio/library?": { data: { items: [], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } },
  "/api/v1/library?": { data: { items: [], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
  "/api/v1/alerts": { data: { alerts: [], capabilities: { create: false, topic: false, keywords: false, sourceFilters: [], schedules: [], history: false, notificationPreferences: false }, preferences: [] } },
};

function installFetch(responses: Record<string, unknown> = emptyResponses) {
  const fetchMock = vi.fn((input: RequestInfo | URL): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> => {
    const payload = responses[String(input)];
    return Promise.resolve(payload === undefined
      ? { ok: false, status: 404, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => payload });
  });
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "legacy"));

describe("workspace overview", () => {
  it("excludes fictional fixtures in production-mode rendering with mocked unavailable services", async () => {
    vi.stubEnv("NODE_ENV", "production");
    installFetch({});
    render(<OverviewPage />);
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByText("Example workspace update")).toBeNull();
    expect(screen.queryByText("Example: a neighborhood tests shared gardens")).toBeNull();
    expect(screen.queryByText("Example study: designing shared spaces")).toBeNull();
    expect(screen.queryByText("Example audio: shared spaces")).toBeNull();
    expect(screen.queryByText(/Live data/i)).toBeNull();
  });
  it("does not label pending mocked requests as received responses", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<OverviewPage />);
    expect(screen.getByText("Checking for service responses.")).toBeDefined();
    expect(screen.queryByText("Each area reflects the latest response received for this view.")).toBeNull();
    expect(screen.queryByText(/Live data/i)).toBeNull();
  });

  it("orients a new user without inventing history, data or fixtures", async () => {
    installFetch();
    render(<OverviewPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Your overview" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Search workspace" })).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Your workspace, at your pace." })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Continue listening" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Latest information" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Saved knowledge" })).toBeNull();
    expect(screen.queryByText(/Development fixtures|fictional examples/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Service availability" })).toBeDefined();
    expect(screen.getByText(/Workspace data uses a same-origin service boundary/)).toBeDefined();
    expect(screen.getByText("Research:").parentElement?.textContent).toContain("No items returned");
    expect(screen.queryByRole("alert")).toBeNull();
    const navigation = screen.getByRole("navigation", { name: "Explore Brintellio" });
    for (const [name, href] of [["Discover", "/app/discover"], ["Understand", "/app/research"], ["Verify", "/app/verify"], ["Listen", "/app/listen"], ["Remember", "/app/library"], ["Open personal workspace", "/app/workspace"]]) {
      expect(within(navigation).getByRole("link", { name }).getAttribute("href")).toBe(href);
    }
    expect(screen.getByText(/do not imply its service is connected/)).toBeDefined();
  });

  it("renders only returned work, history, saved knowledge and source information", async () => {
    installFetch({
      ...emptyResponses,
      "/api/v1/workspaces/personal": { data: { ...workspace.data, projects: [{ id: "project/1", name: "Transit project", description: "A working brief", updatedAt: "2026-12-12T10:00:00.000Z", actions: { edit: true, delete: true } }] } },
      "/api/v1/discover?sort=recent": { data: [{ id: "story/1", title: "City report", excerpt: "A source-backed summary.", sourceId: "city-desk", sourceName: "City Desk", articleUrl: "https://city.example.test/report", publishedAt: "2026-12-11T10:00:00.000Z", retrievedAt: "2026-12-12T10:00:00.000Z" }], page: { nextCursor: null } },
      "/api/v1/research": { data: [{ id: "task/1", question: "How has transit access changed?", status: "completed_with_limitations", createdAt: "2026-12-10T10:00:00.000Z" }], page: { nextCursor: null } },
      "/api/v1/documents?": { data: [{ id: "doc/1", name: "Transit brief.pdf", mimeType: "application/pdf", sizeBytes: 1000, status: "ready", createdAt: "2026-12-09T10:00:00.000Z", actions: { retry: false, remove: false } }], page: { nextCursor: null } },
      "/api/v1/audio/library?": { data: { items: [], recentlyPlayed: [], continueListening: [{ id: "audio-1", audioUrl: "https://audio.example.test/brief.mp3", status: "ready", title: "Transit briefing", resource: { type: "article", id: "story/1", title: "City report" }, durationSeconds: 600, positionSeconds: 120, playbackRates: [1], actions: { queue: false } }], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } },
      "/api/v1/library?": { data: { items: [{ id: "save-1", resourceType: "article", resourceId: "story/1", title: "Saved city report", savedAt: "2026-12-11T10:00:00.000Z", collectionId: null, collectionName: null, actions: { move: false, remove: true } }], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
      "/api/v1/alerts": { data: { alerts: [{ id: "alert-1", name: "Transit monitoring", topic: "Public transit", status: "active", history: [] }], capabilities: { create: false, topic: false, keywords: false, sourceFilters: [], schedules: [], history: false, notificationPreferences: false }, preferences: [] } },
    });
    render(<OverviewPage />);
    expect((await screen.findByRole("link", { name: "Transit project" })).getAttribute("href")).toBe("/app/workspace/projects/project%2F1?workspaceId=workspace-1");
    expect((await screen.findByRole("link", { name: "How has transit access changed?" })).getAttribute("href")).toBe("/app/research?taskId=task%2F1");
    expect((await screen.findByRole("link", { name: "Transit brief.pdf" })).getAttribute("href")).toBe("/app/documents/doc%2F1");
    expect((await screen.findByRole("link", { name: "Saved city report" })).getAttribute("href")).toBe("/app/articles/story%2F1");
    expect((await screen.findAllByRole("link", { name: "City report" })).every((link) => link.getAttribute("href") === "/app/articles/story%2F1")).toBe(true);
    expect(screen.getByRole("link", { name: "City Desk" }).getAttribute("href")).toBe("/app/sources?q=City%20Desk#source-city-desk");
    expect(screen.getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://city.example.test/report");
    expect(screen.getByText("Dec 11, 2026, 10:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Dec 12, 2026, 10:00 AM UTC")).toBeDefined();
    expect(await screen.findByText("Public transit")).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Continue listening" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Open Listen for Transit briefing" }).getAttribute("href")).toBe("/app/listen");
  });

  it("keeps returned projects visible when another service is unavailable and recovers on retry", async () => {
    const responses = { ...emptyResponses, "/api/v1/documents?": undefined, "/api/v1/workspaces/personal": { data: { ...workspace.data, projects: [{ id: "p1", name: "Real project", description: null, updatedAt: null, actions: { edit: true, delete: true } }] } } };
    const fetchMock = installFetch(responses);
    render(<OverviewPage />);
    expect(await screen.findByRole("link", { name: "Real project" })).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toContain("Some workspace services could not be loaded");
    expect(screen.getByText("Documents:").parentElement?.textContent).toContain("unavailable");
    expect(screen.queryByRole("heading", { name: "Recent documents" })).toBeNull();
    fetchMock.mockImplementation(async (input) => ({ ok: true, status: 200, json: async () => (input.toString() === "/api/v1/workspaces/personal" ? responses["/api/v1/workspaces/personal"] : emptyResponses[String(input)]) }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh overview" }));
    await waitFor(() => expect(screen.getByText("Documents:").parentElement?.textContent).toContain("No items returned"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: "Real project" })).toBeDefined();
  });

  it("provides a first-use state and explicitly reports missing services when no endpoints exist", async () => {
    installFetch({});
    render(<OverviewPage />);
    expect(await screen.findByRole("heading", { name: "Your workspace, at your pace." })).toBeDefined();
    expect((await screen.findByRole("alert")).textContent).toContain("No example data is substituted");
    expect(screen.getByText("Personal workspace:").parentElement?.textContent).toContain("not found or is unavailable");
    expect(screen.getByText("Discover:").parentElement?.textContent).toContain("unavailable");
    expect(screen.queryByRole("heading", { name: "Latest information" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Continue listening" })).toBeNull();
    expect(screen.queryByText(/Development fixtures|fictional examples/)).toBeNull();
  });

  it.each([[401, "session could not be verified"], [403, "not available to your account"], [429, "busy"], [500, "could not be reached"]])("reports HTTP %s without exposing provider details", async (status, message) => {
    const fetchMock = installFetch();
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input) => input === "/api/v1/research" ? Promise.resolve({ ok: false, status, json: async () => ({ message: "private detail" }) }) : original!(input));
    render(<OverviewPage />);
    const label = screen.getByText("Research:");
    await waitFor(() => expect(label.parentElement?.textContent).toContain(message));
    expect(label.parentElement?.textContent).not.toContain("private detail");
  });

  it("rejects invalid research IDs instead of producing misleading links", async () => {
    installFetch({ ...emptyResponses, "/api/v1/research": { data: [{ id: "..", question: "Unsafe task", status: "ready", createdAt: "2026-12-10T10:00:00Z" }], page: { nextCursor: null } } });
    render(<OverviewPage />);
    const label = screen.getByText("Research:");
    await waitFor(() => expect(label.parentElement?.textContent).toContain("unreadable data"));
    expect(screen.queryByRole("link", { name: "Unsafe task" })).toBeNull();
  });

  it("permits a valid source name that is not a route identifier", async () => {
    installFetch({ ...emptyResponses, "/api/v1/discover?sort=recent": { data: [{ id: "story-1", title: "A returned story", sourceName: "." }], page: { nextCursor: null } } });
    render(<OverviewPage />);
    expect(await screen.findByRole("link", { name: "A returned story" })).toBeDefined();
    expect(screen.getByText("Discover:").parentElement?.textContent).toContain("Items returned");
  });

  it("identifies documents whose processing failed", async () => {
    installFetch({ ...emptyResponses, "/api/v1/documents?": { data: [{ id: "doc-1", name: "Incomplete document", mimeType: "application/pdf", sizeBytes: 10, status: "failed", createdAt: "2026-12-10T10:00:00Z" }], page: { nextCursor: null } } });
    render(<OverviewPage />);
    const document = await screen.findByRole("link", { name: "Incomplete document" });
    expect(document.closest("li")?.textContent).toMatch(/failed/i);
  });

  it("can refresh while another service has not responded", async () => {
    const fetchMock = installFetch({ ...emptyResponses, "/api/v1/documents?": undefined });
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input) => input === "/api/v1/research" ? new Promise(() => {}) : original!(input));
    render(<OverviewPage />);
    expect(await screen.findByRole("alert")).toBeDefined();
    const refresh = screen.getByRole("button", { name: "Refresh overview" });
    expect((refresh as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(refresh);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => input === "/api/v1/research")).toHaveLength(2));
  });

  it("ignores an old response after refreshing the overview", async () => {
    let resolveOld!: (value: { ok: boolean; status: number; json: () => Promise<unknown> }) => void;
    const oldResponse = new Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>((resolve) => { resolveOld = resolve; });
    const fetchMock = installFetch();
    const original = fetchMock.getMockImplementation();
    let calls = 0;
    fetchMock.mockImplementation((input) => {
      if (input !== "/api/v1/research") return original!(input);
      calls += 1;
      return calls === 1 ? oldResponse : Promise.resolve({ ok: true, status: 200, json: async () => ({ data: [{ id: "new", question: "New result", status: "ready", createdAt: "2026-12-10T10:00:00Z" }], page: { nextCursor: null } }) });
    });
    render(<OverviewPage />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh overview" }));
    expect(await screen.findByRole("link", { name: "New result" })).toBeDefined();
    await act(async () => resolveOld({ ok: true, status: 200, json: async () => ({ data: [{ id: "old", question: "Stale result", status: "ready", createdAt: "2026-12-09T10:00:00Z" }], page: { nextCursor: null } }) }));
    expect(screen.getByRole("link", { name: "New result" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Stale result" })).toBeNull();
  });

  it("reports malformed JSON as unreadable rather than substituting data", async () => {
    const fetchMock = installFetch();
    const original = fetchMock.getMockImplementation();
    fetchMock.mockImplementation((input) => input === "/api/v1/research" ? Promise.resolve({ ok: true, status: 200, json: async () => { throw new Error("unexpected provider content"); } }) : original!(input));
    render(<OverviewPage />);
    const label = screen.getByText("Research:");
    await waitFor(() => expect(label.parentElement?.textContent).toContain("unreadable data"));
    expect(label.parentElement?.textContent).not.toContain("unexpected provider content");
  });

  it("links to current listening and preserves source context without loading stale audio", async () => {
    installFetch({ ...emptyResponses, "/api/v1/audio/library?": { data: { items: [], recentlyPlayed: [], continueListening: [{ id: "audio-1", audioUrl: "https://audio.example.test/brief.mp3", status: "ready", title: "Transit briefing", resource: { type: "article", id: "story-1", title: "City report" }, durationSeconds: 600, positionSeconds: 120, playbackRates: [1], actions: { queue: false } }], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } } });
    render(<OverviewPage />);
    expect((await screen.findByRole("link", { name: "Open Listen for Transit briefing" })).getAttribute("href")).toBe("/app/listen");
    expect(screen.getByRole("link", { name: "City report" }).getAttribute("href")).toBe("/app/articles/story-1");
    expect(screen.queryByRole("button", { name: /Resume/ })).toBeNull();
  });

  it("distinguishes an empty listening history from an empty audio library", async () => {
    const available = { id: "audio-1", audioUrl: "https://audio.example.test/brief.mp3", status: "ready", title: "A recording", resource: { type: "article", id: "story-1", title: "City report" }, durationSeconds: 600, positionSeconds: 0, playbackRates: [1], actions: { queue: false } };
    installFetch({ ...emptyResponses, "/api/v1/audio/library?": { data: { items: [available], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } } });
    render(<OverviewPage />);
    const label = screen.getByText("Listening history:");
    await waitFor(() => expect(label.parentElement?.textContent).toContain("No unfinished listening returned"));
    expect(screen.queryByRole("heading", { name: "Continue listening" })).toBeNull();
  });

  it("opens the shared workspace search from the prominent action", async () => {
    installFetch();
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    render(<OverviewPage />);
    await userEvent.click(screen.getByRole("button", { name: "Search workspace" }));
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "brintellio:open-global-search" }));
  });
});
