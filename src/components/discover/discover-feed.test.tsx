import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { DiscoverFeed } from "./discover-feed";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const leadStory = {
  id: "story-a",
  title: "A reported story",
  excerpt: "A short publisher-provided excerpt.",
  sourceId: "source-1",
  sourceName: "Example Publisher",
  sourceUrl: "https://publisher.example.test/about",
  articleUrl: "https://publisher.example.test/story-a",
  publishedAt: "2026-12-10T09:00:00.000Z",
  retrievedAt: "2026-12-11T07:00:00.000Z",
  freshnessLabel: "Recently found",
  savedItemId: null,
};

function feedResponse(data: unknown[], nextCursor: string | null = null, meta: Record<string, unknown> = {}) {
  return { data, page: { nextCursor }, meta: { requestId: "test-request", ...meta } };
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("Discover feed", () => {
  it("does not report a final empty result after a mocked cursor loop", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(feedResponse([], "same")));
    render(<DiscoverFeed />);
    await user.click(await screen.findByRole("button", { name: "Load more stories" }));
    expect((await screen.findByRole("alert")).textContent).toContain("repeated pagination cursor");
    expect(screen.queryByText("No stories found")).toBeNull();
  });

  it("stops pagination and explains repeated cursors", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => httpResponse(feedResponse([String(input).includes("cursor=") ? { ...leadStory, id: "second", title: "Second story" } : leadStory], "same")));
    render(<DiscoverFeed />);
    await user.click(await screen.findByRole("button", { name: "Load more stories" }));
    expect((await screen.findByRole("alert")).textContent).toContain("repeated pagination cursor");
    expect(screen.queryByRole("button", { name: "Load more stories" })).toBeNull();
  });

  it("shows publisher and publication/retrieval dates separately and only renders backend-related coverage", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(feedResponse([{
      ...leadStory,
      relatedStories: [{
        id: "story-b",
        title: "Related publisher coverage",
        sourceName: "Another Publisher",
        sourceUrl: "https://another.example.test",
        articleUrl: "https://another.example.test/story-b",
        publishedAt: null,
      }],
    }])));
    render(<DiscoverFeed />);

    const card = await screen.findByRole("article");
    expect(within(card).getByRole("link", { name: "Example Publisher" }).getAttribute("href")).toBe("/app/sources?q=Example%20Publisher#source-source-1");
    expect(within(card).getAllByRole("link", { name: "Visit source website" })[0].getAttribute("href")).toBe("https://publisher.example.test/about");
    expect(within(card).getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://publisher.example.test/story-a");
    expect(within(card).getByRole("link", { name: "Read original" }).getAttribute("rel")).toBe("noreferrer");
    expect(within(card).getByText("Freshness: Recently found")).toBeDefined();
    expect(within(card).getByRole("link", { name: "A reported story" }).getAttribute("href")).toBe("/app/articles/story-a");
    expect(within(card).getByText("Dec 10, 2026, 9:00 AM UTC")).toBeDefined();
    expect(within(card).getByText("Dec 11, 2026, 7:00 AM UTC")).toBeDefined();
    await user.click(within(card).getByText(/Other stories grouped by Discover/));
    expect(within(card).getByRole("link", { name: "Another Publisher" })).toBeDefined();
    expect(within(card).getAllByText((_, element) => element?.tagName === "DD" && element.textContent === "not provided")).toHaveLength(2);
    expect(within(card).getByText(/does not establish independent confirmation of the same claim/i)).toBeDefined();
  });

  it("does not invent original links, freshness, or dates when metadata is missing or unsafe", async () => {
    installFetch(async () => httpResponse(feedResponse([{
      id: "story-no-metadata",
      title: "Story with unavailable metadata",
      sourceName: null,
      sourceUrl: "javascript:alert(1)",
      articleUrl: "javascript:alert(1)",
      publishedAt: null,
      retrievedAt: null,
      freshnessLabel: null,
    }])));
    render(<DiscoverFeed />);

    const card = await screen.findByRole("article");
    expect(within(card).getByText("Source not provided")).toBeDefined();
    expect(within(card).getAllByText("not provided")).toHaveLength(2);
    expect(within(card).queryByRole("link", { name: "Read original" })).toBeNull();
    expect(within(card).queryByRole("link", { name: "Visit source website" })).toBeNull();
    expect(within(card).getByText("Freshness: not provided")).toBeDefined();
    expect(within(card).getByText((_, element) => element?.tagName === "DT" && element.textContent?.trim() === "Retrieval date")).toBeDefined();
    expect(within(card).getAllByText((_, element) => element?.tagName === "DD" && element.textContent === "not provided")).toHaveLength(2);
    expect(within(card).getByText("Source website URL not provided")).toBeDefined();
    expect(within(card).getByText("Original story URL not provided")).toBeDefined();
  });

  it("keeps an unknown publication date distinct from a known retrieval date and renders only returned topics", async () => {
    installFetch(async () => httpResponse(feedResponse([{ ...leadStory, publishedAt: null, topicId: "climate/1", topicName: "Climate" }])));
    render(<DiscoverFeed />);

    const row = await screen.findByRole("article");
    expect(within(row).getByText((_, element) => element?.tagName === "DT" && element.textContent?.trim() === "Publication date")).toBeDefined();
    expect(within(row).getByText((_, element) => element?.tagName === "DD" && element.textContent === "not provided")).toBeDefined();
    expect(within(row).getByText("Dec 11, 2026, 7:00 AM UTC")).toBeDefined();
    expect(within(row).getByRole("link", { name: "Climate" }).getAttribute("href")).toBe("/app/topics/climate%2F1");
    expect(within(row).queryByText(/Other stories grouped by Discover/)).toBeNull();
  });

  it("applies search, topic, source, date, and sorting filters to the feed request", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(feedResponse([])));
    render(<DiscoverFeed />);
    await screen.findByText("No stories found");

    await user.type(screen.getByLabelText("Search stories"), "water policy");
    await user.type(screen.getByLabelText("Topic"), "climate");
    await user.type(screen.getByLabelText("Source"), "Journal");
    await user.type(screen.getByLabelText("From"), "2026-12-01");
    await user.type(screen.getByLabelText("To"), "2026-12-11");
    await user.selectOptions(screen.getByLabelText("Sort stories"), "relevance");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const requestedUrl = String(fetchMock.mock.calls[1][0]);
    const params = new URL(requestedUrl, "https://brintellio.example.test").searchParams;
    expect(params.get("q")).toBe("water policy");
    expect(params.get("topic")).toBe("climate");
    expect(params.get("source")).toBe("Journal");
    expect(params.get("from")).toBe("2026-12-01");
    expect(params.get("to")).toBe("2026-12-11");
    expect(params.get("sort")).toBe("relevance");
    expect(screen.getByLabelText("Applied filters").textContent).toContain("Search: water policy");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("water policy");
  });

  it("restores applied filters on browser history navigation and clears them without losing unrelated URL state", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/app/discover?view=compact");
    installFetch(async () => httpResponse(feedResponse([])));
    render(<DiscoverFeed />);
    await screen.findByText("No stories found");
    await user.type(screen.getByLabelText("Search stories"), "water");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(screen.getByLabelText("Applied filters").textContent).toContain("Search: water"));

    act(() => window.history.back());
    await waitFor(() => expect(screen.getByLabelText("Applied filters").textContent).toContain("None"));
    expect((screen.getByLabelText("Search stories") as HTMLInputElement).value).toBe("");
    act(() => window.history.forward());
    await waitFor(() => expect((screen.getByLabelText("Search stories") as HTMLInputElement).value).toBe("water"));
    await user.click(screen.getByRole("button", { name: "Clear applied filters" }));
    expect(new URLSearchParams(window.location.search).get("view")).toBe("compact");
    expect(new URLSearchParams(window.location.search).has("q")).toBe(false);
    expect(screen.getByLabelText("Applied filters").textContent).toContain("None");
  });

  it("rejects reversed date ranges without issuing another request", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(feedResponse([])));
    render(<DiscoverFeed />);
    await screen.findByText("No stories found");

    await user.type(screen.getByLabelText("From"), "2026-12-12");
    await user.type(screen.getByLabelText("To"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(screen.getByRole("alert").textContent).toContain("Start date must be on or before the end date");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops malformed deep-link dates before loading and associates the error with date fields", async () => {
    window.history.replaceState(null, "", "/?from=2026-02-31&to=2026-02-01");
    const fetchMock = installFetch(async () => httpResponse(feedResponse([])));
    render(<DiscoverFeed />);

    expect((await screen.findByRole("alert")).textContent).toContain("Enter a valid start date.");
    const from = screen.getByLabelText("From");
    expect(from.getAttribute("aria-invalid")).toBe("true");
    expect(from.getAttribute("aria-describedby")).toBe("discover-date-error");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const requested = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), "https://brintellio.example.test");
    expect(requested.searchParams.has("from")).toBe(false);
    expect(requested.searchParams.has("to")).toBe(false);
  });

  it("supports cursor pagination and only exposes relevance tuning when returned by the feed", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      const url = new URL(String(input), "https://brintellio.example.test");
      if (url.searchParams.has("cursor")) return httpResponse(feedResponse([{ ...leadStory, id: "story-next", title: "Next page story" }]));
      return httpResponse(feedResponse([leadStory], "cursor-next", { relevanceControl: { min: 10, max: 90, value: 50 } }));
    });
    render(<DiscoverFeed />);

    expect(await screen.findByLabelText("Minimum relevance")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    expect(await screen.findByRole("heading", { name: "Next page story" })).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");
    expect(String(fetchMock.mock.calls[2][0])).toContain("cursor=cursor-next");
  });

  it("allows loading more when a page has no stories but has a next cursor", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => new URL(String(input), "https://example.test").searchParams.has("cursor")
      ? httpResponse(feedResponse([leadStory])) : httpResponse(feedResponse([], "next")));
    render(<DiscoverFeed />);
    expect(await screen.findByText("No stories on this page")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    expect(await screen.findByRole("heading", { name: "A reported story" })).toBeDefined();
  });

  it("persists save and unsave only after successful server responses", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/discover")) return httpResponse(feedResponse([leadStory]));
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      return httpResponse(null, 204);
    });
    render(<DiscoverFeed />);

    await user.click(await screen.findByRole("button", { name: "Save A reported story" }));
    expect(await screen.findByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ resourceType: "article", resourceId: "story-a" }));
    await user.click(screen.getByRole("button", { name: "Remove A reported story from saved items" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove saved story?" });
    await user.click(within(removeDialog).getByRole("button", { name: "Remove saved story" }));
    await waitFor(() => expect(fetchMock.mock.calls[2][1]?.method).toBe("DELETE"));
    expect(String(fetchMock.mock.calls[2][0])).toBe("/api/v1/library/saved-items/saved-1");
    expect(await screen.findByRole("button", { name: "Save A reported story" })).toBeDefined();
  });

  it("keeps saved state on failed save and removal, then lets the user retry", async () => {
    const user = userEvent.setup();
    let saveAttempts = 0;
    let removeAttempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/discover")) return httpResponse(feedResponse([leadStory]));
      if (init?.method === "POST") {
        saveAttempts += 1;
        return saveAttempts === 1 ? httpResponse({}, 503) : httpResponse({ data: { id: "saved-1" } }, 201);
      }
      if (init?.method === "DELETE") {
        removeAttempts += 1;
        return removeAttempts === 1 ? httpResponse({}, 503) : httpResponse(null, 204);
      }
      return httpResponse({}, 404);
    });
    render(<DiscoverFeed />);

    await user.click(await screen.findByRole("button", { name: "Save A reported story" }));
    expect((await screen.findByRole("alert")).textContent).toContain("This story could not be saved");
    expect(screen.getByRole("button", { name: "Save A reported story" })).toBeDefined();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Save A reported story" }));
    await screen.findByRole("button", { name: "Remove A reported story from saved items" });
    await user.click(screen.getByRole("button", { name: "Remove A reported story from saved items" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove saved story?" });
    await user.click(within(removeDialog).getByRole("button", { name: "Remove saved story" }));

    expect((await screen.findByRole("alert")).textContent).toContain("This story could not be removed from saved items");
    expect(screen.getByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Remove A reported story from saved items" }));
    const retryDialog = screen.getByRole("dialog", { name: "Remove saved story?" });
    await user.click(within(retryDialog).getByRole("button", { name: "Remove saved story" }));
    expect(await screen.findByRole("button", { name: "Save A reported story" })).toBeDefined();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(2);
  });

  it("guards same-tick repeated save actions from creating duplicate requests", async () => {
    let resolveSave!: (value: unknown) => void;
    const saveResponse = new Promise<unknown>((resolve) => { resolveSave = resolve; });
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/discover")) return httpResponse(feedResponse([leadStory]));
      if (init?.method === "POST") return saveResponse;
      return httpResponse(null, 204);
    });
    render(<DiscoverFeed />);
    const save = await screen.findByRole("button", { name: "Save A reported story" });

    act(() => {
      save.click();
      save.click();
    });

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    resolveSave(httpResponse({ data: { id: "saved-1" } }, 201));
    expect(await screen.findByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
  });

  it("does not claim success for accepted or unreadable save and removal responses", async () => {
    const user = userEvent.setup();
    let postCount = 0;
    installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/discover")) return httpResponse(feedResponse([leadStory]));
      if (init?.method === "POST") {
        postCount += 1;
        return postCount === 1 ? httpResponse({ data: { id: "pending" } }, 202) : postCount === 2 ? httpResponse({ data: {} }, 201) : httpResponse({ data: { id: "saved-1" } }, 201);
      }
      return httpResponse(null, 202);
    });
    render(<DiscoverFeed />);
    await user.click(await screen.findByRole("button", { name: "Save A reported story" }));
    expect((await screen.findByRole("alert")).textContent).toContain("did not confirm");
    expect(screen.getByRole("button", { name: "Save A reported story" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Save A reported story" }));
    expect((await screen.findByRole("alert")).textContent).toContain("did not confirm");
    await user.click(screen.getByRole("button", { name: "Save A reported story" }));
    await user.click(await screen.findByRole("button", { name: "Remove A reported story from saved items" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove saved story" }));
    expect((await screen.findByRole("alert")).textContent).toContain("did not confirm");
    expect(screen.getByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
  });

  it("preserves a confirmed save when an older feed reload completes later", async () => {
    const user = userEvent.setup();
    let resolvePage!: (value: unknown) => void;
    const delayedPage = new Promise<unknown>((resolve) => { resolvePage = resolve; });
    let feedCalls = 0;
    installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      feedCalls += 1;
      return feedCalls === 1 ? httpResponse(feedResponse([leadStory], "next")) : delayedPage;
    });
    render(<DiscoverFeed />);
    await screen.findByRole("article");
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    await user.click(screen.getByRole("button", { name: "Save A reported story" }));
    await screen.findByRole("button", { name: "Remove A reported story from saved items" });
    await act(async () => resolvePage(httpResponse(feedResponse([leadStory]))));
    expect(await screen.findByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
  });

  it("preserves a confirmed removal when an older feed reload completes later", async () => {
    const user = userEvent.setup();
    let resolvePage!: (value: unknown) => void;
    const delayedPage = new Promise<unknown>((resolve) => { resolvePage = resolve; });
    let feedCalls = 0;
    const savedStory = { ...leadStory, savedItemId: "saved-1" };
    installFetch(async (_input, init) => {
      if (init?.method === "DELETE") return httpResponse(null, 204);
      feedCalls += 1;
      return feedCalls === 1 ? httpResponse(feedResponse([savedStory], "next")) : delayedPage;
    });
    render(<DiscoverFeed />);
    await screen.findByRole("article");
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    await user.click(screen.getByRole("button", { name: "Remove A reported story from saved items" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove saved story" }));
    await screen.findByRole("button", { name: "Save A reported story" });
    await act(async () => resolvePage(httpResponse(feedResponse([savedStory]))));
    expect(await screen.findByRole("button", { name: "Save A reported story" })).toBeDefined();
  });

  it("uses a later refresh to reconcile saved state changed elsewhere", async () => {
    const user = userEvent.setup();
    let savedItemId: string | null = null;
    installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      if (init?.method === "DELETE") return httpResponse(null, 204);
      if (String(input).includes("/api/v1/discover")) return httpResponse(feedResponse([{ ...leadStory, savedItemId }]));
      return httpResponse({}, 404);
    });
    render(<DiscoverFeed />);
    await user.click(await screen.findByRole("button", { name: "Save A reported story" }));
    await screen.findByRole("button", { name: "Remove A reported story from saved items" });
    await user.click(screen.getByRole("button", { name: "Refresh feed" }));
    await screen.findByRole("button", { name: "Save A reported story" });

    savedItemId = "saved-2";
    await user.click(screen.getByRole("button", { name: "Save A reported story" }));
    await user.click(await screen.findByRole("button", { name: "Remove A reported story from saved items" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove saved story" }));
    await screen.findByRole("button", { name: "Save A reported story" });
    await user.click(screen.getByRole("button", { name: "Refresh feed" }));
    await screen.findByRole("button", { name: "Remove A reported story from saved items" });
  });

  it("preserves a save confirmed after an explicit refresh began", async () => {
    const user = userEvent.setup();
    let resolveSave!: (value: unknown) => void;
    let resolveRefresh!: (value: unknown) => void;
    const save = new Promise<unknown>((resolve) => { resolveSave = resolve; });
    const refresh = new Promise<unknown>((resolve) => { resolveRefresh = resolve; });
    let reads = 0;
    installFetch(async (_input, init) => {
      if (init?.method === "POST") return save;
      reads += 1;
      return reads === 1 ? httpResponse(feedResponse([leadStory])) : refresh;
    });
    render(<DiscoverFeed />);
    await user.click(await screen.findByRole("button", { name: "Save A reported story" }));
    await user.click(screen.getByRole("button", { name: "Refresh feed" }));
    await act(async () => resolveSave(httpResponse({ data: { id: "saved-1" } }, 201)));
    await act(async () => resolveRefresh(httpResponse(feedResponse([leadStory]))));
    expect(await screen.findByRole("button", { name: "Remove A reported story from saved items" })).toBeDefined();
  });

  it("discards late results and does not retain stories when a different filter page fails", async () => {
    let resolveOld!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => { resolveOld = resolve; });
    installFetch(async (input) => {
      const params = new URL(String(input), "https://example.test").searchParams;
      if (params.get("q") === "old") return oldResponse;
      if (params.get("q") === "new") return httpResponse({}, 500);
      return httpResponse(feedResponse([leadStory], "next"));
    });
    render(<DiscoverFeed />);
    await screen.findByRole("article");
    act(() => {
      window.history.pushState(null, "", "/?q=old&page=2");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    act(() => {
      window.history.pushState(null, "", "/?q=new&page=2");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect((await screen.findByRole("alert")).textContent).toContain("could not be loaded");
    await act(async () => { resolveOld(httpResponse(feedResponse([{ ...leadStory, title: "Stale result" }]))); });
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.queryByText("Stale result")).toBeNull();
    expect(screen.getByLabelText("Applied filters").textContent).toContain("Search: new");
  });

  it("preserves loaded stories and retries a failed next page without skipping a cursor", async () => {
    const user = userEvent.setup();
    let failNextPage = true;
    const fetchMock = installFetch(async (input) => {
      const url = new URL(String(input), "https://brintellio.example.test");
      if (url.searchParams.has("cursor")) {
        if (failNextPage) {
          failNextPage = false;
          return httpResponse({}, 500);
        }
        return httpResponse(feedResponse([{ ...leadStory, id: "story-next", title: "Next page story" }]));
      }
      return httpResponse(feedResponse([leadStory], "cursor-next"));
    });
    render(<DiscoverFeed />);

    expect(await screen.findByRole("heading", { name: "A reported story" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("heading", { name: "A reported story" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Retry loading stories" }));
    expect(await screen.findByRole("heading", { name: "Next page story" })).toBeDefined();
    expect(new URL(String(fetchMock.mock.calls[4][0]), "https://brintellio.example.test").searchParams.get("cursor")).toBe("cursor-next");
  });

  it("shows unavailable, empty, loading, and retry states without substituting stories", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: { message: "not implemented" } }, 404));
    render(<DiscoverFeed />);

    expect(screen.getByRole("status").textContent).toContain("Loading Discover stories");
    expect((await screen.findByRole("alert")).textContent).toContain("Discover is unavailable");
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("shows a permission state when the service denies feed access", async () => {
    installFetch(async () => httpResponse({}, 403));
    render(<DiscoverFeed />);

    expect((await screen.findByRole("alert")).textContent).toContain("not permitted to access Discover");
    expect(screen.queryByRole("article")).toBeNull();
  });
});
