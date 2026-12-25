import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { ListenLibrary } from "./listen-library";

const audio = {
  id: "audio-1", status: "ready", title: "Morning briefing", audioUrl: "https://media.example.test/signed/audio-1.mp3",
  resource: { type: "article", id: "article-1", title: "Markets update" }, durationSeconds: 600, positionSeconds: 90,
  lastPlayedAt: "2026-12-10T10:00:00.000Z", transcript: "Transcript text from the service.", actions: { queue: true },
};
const library = { data: { items: [audio], recentlyPlayed: [audio], continueListening: [audio], capabilities: { queue: true, playbackRates: [0.75, 1, 1.25] } }, page: { nextCursor: null } };
const audioMocks = vi.hoisted(() => ({
  item: null as { id?: string; url: string; title: string; resumePositionSeconds?: number } | null,
  load: vi.fn((item: { id?: string; url: string; title: string; resumePositionSeconds?: number }) => { audioMocks.item = item; }),
  play: vi.fn().mockResolvedValue(undefined),
  enqueue: vi.fn(),
  pause: vi.fn(),
  queue: [] as { id?: string }[],
  isPlaying: false,
  isBuffering: false,
  unavailable: false,
  progressSaveVersion: 0,
  progressPending: false,
}));

vi.mock("@/components/audio", () => ({
  useAudioPlayer: () => ({ ...audioMocks, item: audioMocks.item }),
  useAudioPlayerActions: () => audioMocks,
  useAudioPlayerState: () => ({ item: audioMocks.item, isPlaying: audioMocks.isPlaying, isBuffering: audioMocks.isBuffering, unavailable: audioMocks.unavailable, queue: audioMocks.queue, progressSaveVersion: audioMocks.progressSaveVersion, progressPending: audioMocks.progressPending }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  audioMocks.item = null;
  audioMocks.load.mockClear();
  audioMocks.play.mockClear();
  audioMocks.pause.mockClear();
  audioMocks.enqueue.mockClear();
  audioMocks.isPlaying = false;
  audioMocks.isBuffering = false;
  audioMocks.unavailable = false;
  audioMocks.progressSaveVersion = 0;
  audioMocks.progressPending = false;
});

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("Listen library", () => {
  it("shows an unavailable state without example audio controls", async () => {
    installFetch(async () => httpResponse({}, 404));
    render(<ListenLibrary />);

    expect(await screen.findByText("The authorized audio library service is unavailable.")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Play Morning briefing/ })).toBeNull();
  });

  it("plays authorized library audio and resumes from the persisted position", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(library));
    render(<ListenLibrary />);

    expect(await screen.findByRole("heading", { name: "Audio library" })).toBeDefined();
    const continueButton = screen.getByRole("button", { name: "Continue Morning briefing" });
    await user.click(continueButton);
    expect(audioMocks.load).toHaveBeenCalledWith(expect.objectContaining({ id: "audio-1", url: audio.audioUrl, resumePositionSeconds: 90, playbackRates: [0.75, 1, 1.25] }));
    expect(audioMocks.play).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("link", { name: "Morning briefing" })[0]?.getAttribute("href")).toBe("/app/articles/article-1");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/audio/library?", expect.objectContaining({ headers: expect.objectContaining({ Accept: "application/json" }) }));
  });

  it("hides stale resume points until a refresh begun after the latest save completes", async () => {
    const user = userEvent.setup();
    let resolveRefresh!: (value: unknown) => void;
    const fetchMock = installFetch(async () => fetchMock.mock.calls.length === 2
      ? new Promise((resolve) => { resolveRefresh = resolve; })
      : httpResponse(library));
    const view = render(<ListenLibrary />);
    await screen.findByRole("button", { name: "Continue Morning briefing" });
    audioMocks.progressSaveVersion = 1;
    view.rerender(<ListenLibrary />);
    expect(screen.getByText(/Listening progress changed/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Continue Morning briefing" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Refresh library" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    audioMocks.progressSaveVersion = 2;
    view.rerender(<ListenLibrary />);
    await act(async () => resolveRefresh(httpResponse(library)));
    expect(await screen.findByText(/Listening progress changed/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Continue Morning briefing" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Refresh library" }));
    expect(await screen.findByRole("button", { name: "Continue Morning briefing" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not expose a resume point during a pending save or a refresh started during it", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(library));
    const view = render(<ListenLibrary />);
    await screen.findByRole("button", { name: "Continue Morning briefing" });
    audioMocks.progressPending = true;
    audioMocks.progressSaveVersion = 1;
    view.rerender(<ListenLibrary />);
    expect(screen.queryByRole("button", { name: "Continue Morning briefing" })).toBeNull();
    expect(screen.getByText(/progress is being saved/i)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Refresh library" }));
    expect(await screen.findByText(/progress is being saved/i)).toBeDefined();
    audioMocks.progressPending = false;
    audioMocks.progressSaveVersion = 2;
    view.rerender(<ListenLibrary />);
    expect(screen.queryByRole("button", { name: "Continue Morning briefing" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Refresh library" }));
    expect(await screen.findByRole("button", { name: "Continue Morning briefing" })).toBeDefined();
  });

  it("uses the active media state to pause and resume audio from library cards", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(library));
    audioMocks.item = { id: "audio-1", url: audio.audioUrl, title: audio.title };
    audioMocks.isPlaying = true;
    const view = render(<ListenLibrary />);

    const pauseButtons = await screen.findAllByRole("button", { name: "Pause Morning briefing" });
    await user.click(pauseButtons[0] as HTMLElement);
    expect(audioMocks.pause).toHaveBeenCalledOnce();
    audioMocks.isPlaying = false;
    view.rerender(<ListenLibrary />);
    await user.click(screen.getAllByRole("button", { name: "Resume Morning briefing" })[0] as HTMLElement);
    expect(audioMocks.play).toHaveBeenCalledOnce();
  });

  it("replaces an expired active item with the refreshed authorized media URL", async () => {
    const user = userEvent.setup();
    const refreshedUrl = "https://media.example.test/signed/refreshed-audio.mp3";
    let requestCount = 0;
    const fetchMock = installFetch(async () => ++requestCount === 1
      ? httpResponse(library)
      : httpResponse({ ...library, data: { ...library.data, items: [{ ...audio, audioUrl: refreshedUrl }], recentlyPlayed: [], continueListening: [] } }));
    audioMocks.item = { id: "audio-1", url: audio.audioUrl, title: audio.title };
    audioMocks.unavailable = true;
    render(<ListenLibrary />);

    await user.click(await screen.findByRole("button", { name: "Refresh library" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole("button", { name: "Retry Morning briefing" }));
    expect(audioMocks.load).toHaveBeenCalledWith(expect.objectContaining({ id: "audio-1", url: refreshedUrl }));
    expect(audioMocks.play).toHaveBeenCalledOnce();
  });

  it("shows an explicit empty library without creating playable placeholders", async () => {
    installFetch(async () => httpResponse({ data: { items: [], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } }));
    render(<ListenLibrary />);

    expect(await screen.findByText("No generated audio is available")).toBeDefined();
    expect(screen.getByText("No listening history yet")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Play/ })).toBeNull();
  });

  it("shows service transcripts and capability-gated queue controls", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(library));
    render(<ListenLibrary />);
    await screen.findByRole("heading", { name: "Audio library" });
    expect(screen.getAllByText("Transcript text from the service.").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Add to queue: Morning briefing" }));
    expect(audioMocks.enqueue).toHaveBeenCalledWith(expect.objectContaining({ id: "audio-1", queueSupported: true }));
  });

  it("searches the authorized audio catalog through the API", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(library));
    render(<ListenLibrary />);
    await user.type(await screen.findByRole("searchbox", { name: "Search audio library" }), "markets");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/audio/library?q=markets")).toBe(true));
  });

  it("keeps loaded audio visible and retries after a later page fails", async () => {
    const user = userEvent.setup();
    const nextPage = { ...audio, id: "audio-2", title: "Second briefing" };
    let nextPageAttempts = 0;
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url.includes("cursor=next")) {
        nextPageAttempts += 1;
        if (nextPageAttempts === 1) return httpResponse({}, 500);
        return httpResponse({ data: { items: [nextPage], recentlyPlayed: [], continueListening: [], capabilities: { queue: true, playbackRates: [1] } }, page: { nextCursor: null } });
      }
      return httpResponse({ ...library, page: { nextCursor: "next" } });
    });
    render(<ListenLibrary />);

    expect(await screen.findByRole("heading", { name: "Audio library" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more audio" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The next page could not be loaded");
    expect(screen.getAllByRole("heading", { name: "Morning briefing" })).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Retry loading more audio" }));
    expect(await screen.findByRole("heading", { name: "Second briefing" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("does not retain a previous query's audio when a different paginated query fails", async () => {
    installFetch(async (input) => String(input).includes("q=other") ? httpResponse({}, 500) : httpResponse(library));
    render(<ListenLibrary />);
    await screen.findByRole("heading", { name: "Audio library" });
    act(() => {
      window.history.pushState(null, "", "/app/listen?q=other&page=2");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect((await screen.findByRole("alert")).textContent).toContain("Your audio library could not be loaded");
    expect(screen.queryByRole("heading", { name: "Morning briefing" })).toBeNull();
  });
});
