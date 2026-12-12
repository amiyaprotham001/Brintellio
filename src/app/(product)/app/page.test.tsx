import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import OverviewPage from "./page";

const audio = vi.hoisted(() => ({ load: vi.fn(), play: vi.fn() }));
vi.mock("@/components/audio", () => ({ useAudioPlayerActions: () => audio }));

const emptyResponses: Record<string, unknown> = {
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
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("workspace overview", () => {
  it("prioritizes available actions and presents honest empty service states", async () => {
    installFetch();
    render(<OverviewPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Your overview" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Start here" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Search workspace" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Start research" }).getAttribute("href")).toBe("/app/research");
    expect(screen.getByRole("link", { name: "Upload a document" }).getAttribute("href")).toBe("/app/documents#document-upload");

    expect(await screen.findByText("The discovery service returned no recent stories.")).toBeDefined();
    expect(screen.getByText("No research tasks have been returned yet. Start a research task when you are ready.")).toBeDefined();
    expect(screen.getByText("No documents have been returned for your account yet.")).toBeDefined();
    expect(screen.getByText("No saved resources have been returned yet. Save a story or report to keep it close.")).toBeDefined();
    expect(screen.getByText("Reading progress is not reported by a connected service, so this overview does not guess where you left off.")).toBeDefined();
    expect(screen.getByText("No ranked trend source is connected. Popularity is not inferred from story counts or sample data.")).toBeDefined();
  });

  it("uses real service responses for feed, research, documents, listening, saved items, and alert activity", async () => {
    const responses = {
      ...emptyResponses,
      "/api/v1/discover?sort=recent": { data: [{ id: "story-1", title: "Verified city report", excerpt: "A source-backed summary.", sourceId: "source-city-desk", sourceName: "City Desk", sourceUrl: "https://city.example.test", articleUrl: "https://city.example.test/reports/transit", publishedAt: "2026-12-11T10:00:00.000Z", retrievedAt: "2026-12-12T10:00:00.000Z", freshnessLabel: "Recently found" }], page: { nextCursor: null } },
      "/api/v1/research": { data: [{ id: "task-1", question: "How has transit access changed?", status: "completed_with_limitations", createdAt: "2026-12-10T10:00:00.000Z" }], page: { nextCursor: null } },
      "/api/v1/documents?": { data: [{ id: "doc-1", name: "Transit brief.pdf", mimeType: "application/pdf", sizeBytes: 1000, status: "ready", createdAt: "2026-12-09T10:00:00.000Z", actions: { retry: false, remove: false } }], page: { nextCursor: null } },
      "/api/v1/audio/library?": { data: { items: [], recentlyPlayed: [], continueListening: [{ id: "audio-1", audioUrl: "https://audio.example.test/brief.mp3", status: "ready", title: "Transit briefing", resource: { type: "article", id: "story-1", title: "Verified city report" }, durationSeconds: 600, positionSeconds: 120, playbackRates: [1], actions: { queue: false } }], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } },
      "/api/v1/library?": { data: { items: [{ id: "save-1", resourceType: "article", resourceId: "story-1", title: "Verified city report", savedAt: "2026-12-11T10:00:00.000Z", collectionId: null, collectionName: null, actions: { move: false, remove: true } }], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
      "/api/v1/alerts": { data: { alerts: [{ id: "alert-1", name: "Transit monitoring", topic: "Public transit", status: "active", history: [{ id: "event-1", occurredAt: "2026-12-12T10:00:00.000Z", message: "A new matching source was found." }] }], capabilities: { create: false, topic: false, keywords: false, sourceFilters: [], schedules: [], history: false, notificationPreferences: false }, preferences: [] } },
    };
    installFetch(responses);
    render(<OverviewPage />);

    const storyLinks = await screen.findAllByRole("link", { name: "Verified city report" });
    expect(storyLinks.some((link) => link.getAttribute("href") === "/app/articles/story-1")).toBe(true);
    expect(screen.getByRole("link", { name: "City Desk" }).getAttribute("href")).toBe("/app/sources?q=City%20Desk#source-source-city-desk");
    expect(screen.getByRole("link", { name: "Visit source website" }).getAttribute("href")).toBe("https://city.example.test/");
    expect(screen.getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://city.example.test/reports/transit");
    expect(screen.getByText("Dec 11, 2026, 10:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Dec 12, 2026, 10:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Freshness: Recently found")).toBeDefined();
    expect(screen.getByRole("link", { name: "How has transit access changed?" }).getAttribute("href")).toBe("/app/research?taskId=task-1");
    expect(screen.getByRole("link", { name: "Transit brief.pdf" }).getAttribute("href")).toBe("/app/documents/doc-1");
    expect(screen.getByText("completed with limitations")).toBeDefined();
    expect(screen.getByText("Public transit")).toBeDefined();
    expect(screen.getByText("A new matching source was found.")).toBeDefined();

    await userEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(audio.load).toHaveBeenCalledWith(expect.objectContaining({ id: "audio-1", resumePositionSeconds: 120 }));
    expect(audio.play).toHaveBeenCalledOnce();
  });

  it("isolates clearly labeled development fixtures from production workspace data", async () => {
    installFetch();
    render(<OverviewPage />);

    const preview = screen.getByText("Development fixtures · fictional examples, not workspace data");
    expect(preview).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Example: a neighborhood tests shared gardens" })).toBeNull();
    expect(await screen.findByText("The discovery service returned no recent stories.")).toBeDefined();

    cleanup();
    vi.stubEnv("NODE_ENV", "production");
    installFetch();
    render(<OverviewPage />);
    expect(screen.queryByText(/Development fixtures/)).toBeNull();
    expect(screen.queryByText("Example: a neighborhood tests shared gardens")).toBeNull();
    expect(await screen.findByText("The discovery service returned no recent stories.")).toBeDefined();
  });

  it("distinguishes an unavailable service and retries it without substituting fixtures", async () => {
    const fetchMock = installFetch({ ...emptyResponses, "/api/v1/documents?": undefined });
    render(<OverviewPage />);
    expect(await screen.findByText("This service is not connected yet. No example data is shown here.")).toBeDefined();
    expect(screen.getByText("Source: GET /api/v1/documents")).toBeDefined();

    fetchMock.mockImplementation(async (input) => ({ ok: true, status: 200, json: async () => emptyResponses[String(input)] }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh overview" }));
    await waitFor(() => expect(screen.getByText("No documents have been returned for your account yet.")).toBeDefined());
  });

  it("opens workspace search from its supported quick action", async () => {
    installFetch();
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    render(<OverviewPage />);
    await userEvent.click(screen.getByRole("button", { name: "Search workspace" }));
    expect(dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "brintellio:open-global-search" }));
  });
});
