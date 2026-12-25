import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { DigestFeed } from "./digest-feed";

const audioMocks = vi.hoisted(() => ({ load: vi.fn(), play: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/audio", () => ({ useAudioPlayer: () => audioMocks, useAudioPlayerActions: () => audioMocks }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

const entry = {
  story: {
    id: "article-1",
    title: "A digest story",
    sourceId: "source-1",
    sourceName: "Digest publisher",
    sourceUrl: "https://publisher.example.test",
    articleUrl: "https://publisher.example.test/article",
    publishedAt: "2026-12-09T12:00:00.000Z",
    retrievedAt: "2026-12-10T12:00:00.000Z",
    freshnessLabel: "Recently found",
    savedItemId: null,
    relatedStories: [{ id: "related-1", title: "Related coverage", sourceName: "Another publisher", publishedAt: null }],
  },
  summary: { text: "A clearly identified generated summary.", origin: "ai_generated", generatedAt: "2026-12-10T13:00:00.000Z" },
  keyPoints: { items: ["First key point", "Second key point"], origin: "ai_generated" },
  audioUrl: "https://media.example.test/digest.mp3",
};

function digestResponse(data: unknown, nextCursor: string | null = null) {
  return { data, page: { nextCursor }, meta: { requestId: "digest-test" } };
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("Digest experience", () => {
  it("allows a mocked empty page with a cursor to load later items", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => httpResponse(digestResponse({ entries: String(input).includes("cursor=") ? [entry] : [] }, String(input).includes("cursor=") ? null : "next")));
    render(<DigestFeed />);
    expect(await screen.findByText("No digest items on this page")).toBeDefined();
    expect(screen.queryByText("No digest items found")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Load more digest items" }));
    expect(await screen.findByRole("link", { name: "A digest story" })).toBeDefined();
  });

  it("reports a mocked repeated cursor instead of a final empty digest", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(digestResponse({ entries: [] }, "same")));
    render(<DigestFeed />);
    await user.click(await screen.findByRole("button", { name: "Load more digest items" }));
    expect((await screen.findByRole("alert")).textContent).toContain("repeated pagination cursor");
    expect(screen.queryByText("No digest items found")).toBeNull();
  });

  it("distinguishes generated summaries, original content, attribution, dates, and backend groups", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(digestResponse({ groups: [{ id: "group-1", label: "Week supplied by service", entries: [entry] }] })));
    render(<DigestFeed />);

    const article = await screen.findByRole("article");
    expect(within(article).getByRole("heading", { name: "AI-generated summary" })).toBeDefined();
    expect(within(article).getByText(/Generated interpretation, separate from the original publisher content/i)).toBeDefined();
    expect(within(article).getByRole("group", { name: "Quick actions for A digest story" })).toBeDefined();
    expect(within(article).getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://publisher.example.test/article");
    expect(within(article).getByRole("link", { name: "Digest publisher" }).getAttribute("href")).toBe("/app/sources?q=Digest%20publisher#source-source-1");
    expect(within(article).getByText("Dec 9, 2026, 12:00 PM UTC")).toBeDefined();
    expect(within(article).getByText("Dec 10, 2026, 12:00 PM UTC")).toBeDefined();
    expect(within(article).getByText("Freshness: Recently found")).toBeDefined();
    const keyPoints = within(article).getByRole("region", { name: "Key points for A digest story" });
    expect(within(keyPoints).getByRole("list")).toBeDefined();
    await user.click(within(article).getByText(/Other stories grouped by Discover/));
    expect(within(article).getByText("Related coverage")).toBeDefined();
    expect(within(article).getByText(/does not establish independent confirmation of the same claim/i)).toBeDefined();
    expect(screen.getByRole("region", { name: "Week supplied by service" })).toBeDefined();
    expect(screen.queryByText(/Daily digest/)).toBeNull();
  });

  it("applies digest filters and optional day/week grouping to the service request", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(digestResponse({ entries: [] })));
    render(<DigestFeed />);
    await screen.findByText("No digest items found");

    await user.type(screen.getByLabelText("Search digest"), "energy policy");
    await user.type(screen.getByLabelText("Topic"), "energy");
    await user.type(screen.getByLabelText("Source"), "Journal");
    await user.type(screen.getByLabelText("From"), "2026-12-01");
    await user.type(screen.getByLabelText("To"), "2026-12-11");
    await user.selectOptions(screen.getByLabelText("Group by"), "week");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const params = new URL(String(fetchMock.mock.calls[1][0]), "https://brintellio.example.test").searchParams;
    expect(params.get("q")).toBe("energy policy");
    expect(params.get("topic")).toBe("energy");
    expect(params.get("source")).toBe("Journal");
    expect(params.get("from")).toBe("2026-12-01");
    expect(params.get("to")).toBe("2026-12-11");
    expect(params.get("groupBy")).toBe("week");
  });

  it("does not send malformed date ranges from a deep link", async () => {
    window.history.replaceState(null, "", "/?from=2026-02-31&to=2026-02-01");
    const fetchMock = installFetch(async () => httpResponse(digestResponse({ entries: [] })));
    render(<DigestFeed />);

    expect((await screen.findByRole("alert")).textContent).toContain("Enter a valid start date.");
    expect(screen.getByLabelText("From").getAttribute("aria-describedby")).toBe("digest-date-error");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const requested = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), "https://brintellio.example.test");
    expect(requested.searchParams.has("from")).toBe(false);
    expect(requested.searchParams.has("to")).toBe(false);
  });

  it("calls the shared audio player only for service-provided audio", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(digestResponse({ entries: [entry] })));
    render(<DigestFeed />);

    await user.click(await screen.findByRole("button", { name: "Listen" }));
    expect(audioMocks.load).toHaveBeenCalledWith({ url: "https://media.example.test/digest.mp3", title: "A digest story" });
    expect(audioMocks.play).toHaveBeenCalledOnce();
  });

  it("saves and unsaves with server confirmation, without optimistic changes on failure", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/digests")) return httpResponse(digestResponse({ entries: [entry] }));
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-article" } }, 201);
      return httpResponse(null, 204);
    });
    render(<DigestFeed />);

    await user.click(await screen.findByRole("button", { name: "Save A digest story" }));
    expect(await screen.findByRole("button", { name: "Remove A digest story from saved items" })).toBeDefined();
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ resourceType: "article", resourceId: "article-1" }));
    await user.click(screen.getByRole("button", { name: "Remove A digest story from saved items" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove saved story?" });
    expect(within(removeDialog).getByText(/source article is not deleted/)).toBeDefined();
    await user.click(within(removeDialog).getByRole("button", { name: "Remove saved story" }));
    await waitFor(() => expect(fetchMock.mock.calls[2][1]?.method).toBe("DELETE"));
    expect(await screen.findByRole("button", { name: "Save A digest story" })).toBeDefined();
  });

  it("keeps the reported saved state when removal is accepted but not confirmed", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/digests")) return httpResponse(digestResponse({ entries: [{ ...entry, story: { ...entry.story, savedItemId: "saved-article" } }] }));
      if (init?.method === "DELETE") return httpResponse({}, 202);
      return httpResponse({}, 500);
    });
    render(<DigestFeed />);
    await user.click(await screen.findByRole("button", { name: "Remove A digest story from saved items" }));
    await user.click(within(screen.getByRole("dialog", { name: "Remove saved story?" })).getByRole("button", { name: "Remove saved story" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.getByRole("button", { name: "Remove A digest story from saved items" })).toBeDefined();
  });

  it("uses a later refresh to reconcile saved state changed elsewhere", async () => {
    const user = userEvent.setup();
    let savedItemId: string | null = null;
    installFetch(async (_input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      if (init?.method === "DELETE") return httpResponse(null, 204);
      return httpResponse(digestResponse({ entries: [{ ...entry, story: { ...entry.story, savedItemId } }] }));
    });
    render(<DigestFeed />);
    await user.click(await screen.findByRole("button", { name: "Save A digest story" }));
    await screen.findByRole("button", { name: "Remove A digest story from saved items" });
    await user.click(screen.getByRole("button", { name: "Refresh digest" }));
    await screen.findByRole("button", { name: "Save A digest story" });

    savedItemId = "saved-2";
    await user.click(screen.getByRole("button", { name: "Save A digest story" }));
    await user.click(await screen.findByRole("button", { name: "Remove A digest story from saved items" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove saved story" }));
    await screen.findByRole("button", { name: "Save A digest story" });
    await user.click(screen.getByRole("button", { name: "Refresh digest" }));
    await screen.findByRole("button", { name: "Remove A digest story from saved items" });
  });

  it("preserves a confirmed save against a digest read started earlier", async () => {
    const user = userEvent.setup();
    let resolveRead!: (value: unknown) => void;
    const delayed = new Promise<unknown>((resolve) => { resolveRead = resolve; });
    let reads = 0;
    installFetch(async (_input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      reads += 1;
      return reads === 1 ? httpResponse(digestResponse({ entries: [entry] }, "next")) : delayed;
    });
    render(<DigestFeed />);
    await user.click(await screen.findByRole("button", { name: "Load more digest items" }));
    await user.click(screen.getByRole("button", { name: "Save A digest story" }));
    await screen.findByRole("button", { name: "Remove A digest story from saved items" });
    await act(async () => resolveRead(httpResponse(digestResponse({ entries: [entry] }))));
    expect(await screen.findByRole("button", { name: "Remove A digest story from saved items" })).toBeDefined();
  });

  it("keeps publication and retrieval dates distinct when publication is unknown", async () => {
    installFetch(async () => httpResponse(digestResponse({ entries: [{ ...entry, story: { ...entry.story, publishedAt: null } }] })));
    render(<DigestFeed />);
    const article = await screen.findByRole("article");
    const dates = article.querySelector("dl") as HTMLElement;
    expect(within(dates).getByText("Publication date").nextElementSibling?.textContent).toBe("not provided");
    expect(within(dates).getByText("Dec 10, 2026, 12:00 PM UTC")).toBeDefined();
    expect(within(dates).queryByText("Dec 9, 2026, 12:00 PM UTC")).toBeNull();
  });

  it("shows loading, empty, unavailable, and refresh retry states without generating status", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<DigestFeed />);

    expect(screen.getByRole("status").textContent).toContain("Loading your digest");
    expect((await screen.findByRole("alert")).textContent).toContain("Digest is unavailable");
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
