import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { TopicDetails } from "./topic-details";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const topicStory = {
  id: "topic-story-1",
  title: "Topic-related report",
  sourceId: "source-1",
  sourceName: "A publisher",
  sourceUrl: "https://publisher.example.test",
  articleUrl: "https://publisher.example.test/report",
  publishedAt: null,
  retrievedAt: "2026-12-10T12:00:00.000Z",
  freshnessLabel: "Recently found",
};

function topicResponse(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      topic: { id: "topic-1", name: "Clean transport", description: "Reports about transport.", followed: false, monitoring: null },
      stories: [topicStory],
      relatedTopics: [{ id: "topic-2", name: "Public transit", description: "Transit policy." }],
      ...overrides,
    },
    page: { nextCursor: null },
  };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("topic details", () => {
  it("distinguishes a mocked empty page with a cursor from a final empty result", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => httpResponse({ ...topicResponse({ stories: String(input).includes("cursor=") ? [topicStory] : [] }), page: { nextCursor: String(input).includes("cursor=") ? null : "next" } }));
    render(<TopicDetails topicId="topic-1" />);
    expect(await screen.findByText("No related stories on this page. More results may be available.")).toBeDefined();
    expect(screen.queryByText("No related stories match these filters.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Load more stories" }));
    expect(await screen.findByRole("link", { name: "Topic-related report" })).toBeDefined();
  });

  it("reports a mocked cursor loop without claiming no stories match", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse({ ...topicResponse({ stories: [] }), page: { nextCursor: "same" } }));
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Load more stories" }));
    expect((await screen.findByRole("alert")).textContent).toContain("repeated pagination cursor");
    expect(screen.queryByText("No related stories match these filters.")).toBeNull();
  });

  it("rejects malformed mocked related topics instead of presenting an empty list", async () => {
    installFetch(async () => httpResponse(topicResponse({ relatedTopics: [{ id: 42, name: "Invalid topic" }] })));
    render(<TopicDetails topicId="topic-1" />);
    expect((await screen.findByRole("alert")).textContent).toContain("could not be read");
    expect(screen.queryByText("No related topics are available.")).toBeNull();
  });

  it("does not retain unrelated stories when a different filter page fails", async () => {
    window.history.replaceState(null, "", "/app/topics/topic-1?q=old&page=2");
    installFetch(async (input) => {
      const url = new URL(String(input), "https://brintellio.example.test");
      if (url.searchParams.get("q") === "new") return httpResponse({}, 503);
      const second = url.searchParams.has("cursor");
      return httpResponse({ ...topicResponse({ stories: [{ ...topicStory, id: second ? "old-2" : "old-1", title: second ? "Old second story" : "Old first story" }] }), page: { nextCursor: second ? null : "next" } });
    });
    render(<TopicDetails topicId="topic-1" />);
    expect(await screen.findByRole("link", { name: "Old second story" })).toBeDefined();
    await act(async () => { window.history.pushState(null, "", "/app/topics/topic-1?q=new&page=2"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Old first story" })).toBeNull();
  });

  it("shows backend topic and provenance, monitoring and missing-date states, and valid related-topic navigation", async () => {
    installFetch(async () => httpResponse(topicResponse()));
    render(<TopicDetails topicId="topic-1" />);

    expect(await screen.findByRole("heading", { level: 1, name: "Clean transport" })).toBeDefined();
    const stories = screen.getByRole("region", { name: "Latest related stories" });
    expect(within(stories).getByRole("link", { name: "A publisher" }).getAttribute("href")).toBe("/app/sources?q=A%20publisher#source-source-1");
    expect(within(stories).getByText((_, element) => element?.tagName === "DD" && element.textContent === "not provided")).toBeDefined();
    expect(within(stories).getByText("Dec 10, 2026, 12:00 PM UTC")).toBeDefined();
    expect(within(stories).getByText("Freshness: Recently found")).toBeDefined();
    expect(within(stories).getByRole("link", { name: "Visit source website" }).getAttribute("href")).toBe("https://publisher.example.test/");
    expect(within(stories).getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://publisher.example.test/report");
    expect(screen.getByText("Monitoring information is not available for this topic.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Public transit" }).getAttribute("href")).toBe("/app/topics/topic-2");
  });

  it("filters topic stories and follows only after server confirmation", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).endsWith("/follow") && init?.method === "POST") return httpResponse({ data: { followed: true } });
      if (String(input).endsWith("/follow") && init?.method === "DELETE") return httpResponse(null, 204);
      if (String(input) === "/api/v1/library/saved-items" && init?.method === "POST") return httpResponse({ data: { id: "saved-topic-story" } }, 201);
      if (String(input).includes("/api/v1/library/saved-items/") && init?.method === "DELETE") return httpResponse(null, 204);
      return httpResponse(topicResponse());
    });
    render(<TopicDetails topicId="topic-1" />);
    await screen.findByRole("heading", { level: 1, name: "Clean transport" });

    await user.type(screen.getByLabelText("Search stories"), "transit");
    await user.type(screen.getByLabelText("Source"), "publisher");
    await user.type(screen.getByLabelText("From"), "2026-12-01");
    await user.type(screen.getByLabelText("To"), "2026-12-11");
    await user.selectOptions(screen.getByLabelText("Sort stories"), "relevance");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const filterUrl = new URL(String(fetchMock.mock.calls[1][0]), "https://brintellio.example.test");
    expect(filterUrl.searchParams.get("source")).toBe("publisher");
    expect(filterUrl.searchParams.get("from")).toBe("2026-12-01");
    expect(filterUrl.searchParams.get("sort")).toBe("relevance");

    await user.click(screen.getByRole("button", { name: "Follow topic" }));
    expect(await screen.findByRole("button", { name: "Unfollow topic" })).toBeDefined();
    expect(String(fetchMock.mock.calls[2][0])).toBe("/api/v1/topics/topic-1/follow");
    expect(fetchMock.mock.calls[2][1]?.method).toBe("POST");
    await user.click(screen.getByRole("button", { name: "Unfollow topic" }));
    expect(await screen.findByRole("button", { name: "Follow topic" })).toBeDefined();
    expect(fetchMock.mock.calls[3][1]?.method).toBe("DELETE");

    await user.click(screen.getByRole("button", { name: "Save Topic-related report" }));
    expect(await screen.findByRole("button", { name: "Remove Topic-related report from saved items" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Remove Topic-related report from saved items" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove saved story?" });
    await user.click(within(removeDialog).getByRole("button", { name: "Remove saved story" }));
    await waitFor(() => expect(fetchMock.mock.calls[5][1]?.method).toBe("DELETE"));
    expect(String(fetchMock.mock.calls[5][0])).toBe("/api/v1/library/saved-items/saved-topic-story");
  });

  it("reports unavailable topic data and following without fabricating content", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<TopicDetails topicId="missing-topic" />);

    expect((await screen.findByRole("alert")).textContent).toContain("Topic details are unavailable");
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("does not claim a saved story when the server only accepts a pending request", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => String(input) === "/api/v1/library/saved-items" && init?.method === "POST"
      ? httpResponse({ data: { id: "pending" } }, 202)
      : httpResponse(topicResponse()));
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Save Topic-related report" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.getByRole("button", { name: "Save Topic-related report" })).toBeDefined();
  });

  it("uses a later refresh to reconcile saved state changed elsewhere", async () => {
    const user = userEvent.setup();
    let savedItemId: string | null = null;
    installFetch(async (_input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      if (init?.method === "DELETE") return httpResponse(null, 204);
      return httpResponse(topicResponse({ stories: [{ ...topicStory, savedItemId }] }));
    });
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Save Topic-related report" }));
    await screen.findByRole("button", { name: "Remove Topic-related report from saved items" });
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByRole("button", { name: "Save Topic-related report" });

    savedItemId = "saved-2";
    await user.click(screen.getByRole("button", { name: "Save Topic-related report" }));
    await user.click(await screen.findByRole("button", { name: "Remove Topic-related report from saved items" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove saved story" }));
    await screen.findByRole("button", { name: "Save Topic-related report" });
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByRole("button", { name: "Remove Topic-related report from saved items" });
  });

  it("preserves a confirmed save against a topic read started earlier", async () => {
    const user = userEvent.setup();
    const delayed = deferred<ReturnType<typeof httpResponse>>();
    let reads = 0;
    installFetch(async (_input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-1" } }, 201);
      reads += 1;
      return reads === 1 ? httpResponse({ ...topicResponse(), page: { nextCursor: "next" } }) : delayed.promise;
    });
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Load more stories" }));
    await user.click(screen.getByRole("button", { name: "Save Topic-related report" }));
    await screen.findByRole("button", { name: "Remove Topic-related report from saved items" });
    await act(async () => delayed.resolve(httpResponse(topicResponse())));
    expect(await screen.findByRole("button", { name: "Remove Topic-related report from saved items" })).toBeDefined();
  });

  it("does not send reversed date ranges from a deep link", async () => {
    window.history.replaceState(null, "", "/?from=2026-12-12&to=2026-12-01");
    const fetchMock = installFetch(async () => httpResponse(topicResponse()));
    render(<TopicDetails topicId="topic-1" />);

    expect((await screen.findByRole("alert")).textContent).toContain("Start date must be on or before the end date.");
    expect(screen.getByLabelText("To").getAttribute("aria-describedby")).toBe("topic-date-error");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const requested = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), "https://brintellio.example.test");
    expect(requested.searchParams.has("from")).toBe(false);
    expect(requested.searchParams.has("to")).toBe(false);
  });

  it.each([
    ["malformed follow response", false, async () => httpResponse({ data: { followed: false } })],
    ["accepted but unconfirmed follow", false, async () => httpResponse({ data: { followed: true } }, 202)],
    ["invalid follow JSON", false, async () => ({ ok: true, status: 200, json: async () => { throw new Error("invalid JSON"); } })],
    ["network failure", false, async () => { throw new Error("network"); }],
    ["unexpected unfollow success status", true, async () => httpResponse({}, 200)],
    ["server failure", true, async () => httpResponse({}, 503)],
  ])("requires a fresh read after %s", async (_name, followed, mutate) => {
    const user = userEvent.setup();
    let reads = 0;
    installFetch(async (input) => {
      if (String(input).endsWith("/follow")) return mutate();
      reads += 1;
      return httpResponse(topicResponse({ topic: { id: "topic-1", name: "Clean transport", followed: reads > 1 ? !followed : followed } }));
    });
    render(<TopicDetails topicId="topic-1" />);
    const button = await screen.findByRole("button", { name: followed ? "Unfollow topic" : "Follow topic" });
    button.focus();
    await user.keyboard("{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.queryByRole("button", { name: /^(Unfollow|Follow) topic$/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("button", { name: followed ? "Follow topic" : "Unfollow topic" })).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a rejected follow without inventing success", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => String(input).endsWith("/follow") ? httpResponse({}, 403) : httpResponse(topicResponse()));
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Follow topic" }));
    expect((await screen.findByRole("alert")).textContent).toContain("not permitted");
    expect(screen.getByRole("button", { name: "Follow topic" })).toBeDefined();
  });

  it("does not let a refetch begun during a follow overwrite its confirmation", async () => {
    const user = userEvent.setup();
    const mutation = deferred<ReturnType<typeof httpResponse>>();
    const read = deferred<ReturnType<typeof httpResponse>>();
    let reads = 0;
    installFetch(async (input) => {
      if (String(input).endsWith("/follow")) return mutation.promise;
      reads += 1;
      return reads === 1 ? httpResponse(topicResponse()) : read.promise;
    });
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Follow topic" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await act(async () => { mutation.resolve(httpResponse({ data: { followed: true } })); });
    await act(async () => { read.resolve(httpResponse(topicResponse())); });
    expect(await screen.findByRole("button", { name: "Unfollow topic" })).toBeDefined();
  });

  it("does not treat a refetch started during a failed mutation as confirmation", async () => {
    const user = userEvent.setup();
    const mutation = deferred<ReturnType<typeof httpResponse>>();
    const read = deferred<ReturnType<typeof httpResponse>>();
    let reads = 0;
    installFetch(async (input) => {
      if (String(input).endsWith("/follow")) return mutation.promise;
      reads += 1;
      return reads === 1 ? httpResponse(topicResponse()) : read.promise;
    });
    render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Follow topic" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await act(async () => { mutation.resolve(httpResponse({}, 503)); });
    await act(async () => { read.resolve(httpResponse(topicResponse())); });
    expect((await screen.findByRole("alert")).textContent).toContain("could not be confirmed");
    expect(screen.queryByRole("button", { name: /^(Unfollow|Follow) topic$/ })).toBeNull();
  });

  it("isolates navigation from pending mutations and pagination state", async () => {
    const user = userEvent.setup();
    const mutation = deferred<ReturnType<typeof httpResponse>>();
    const nextTopic = deferred<ReturnType<typeof httpResponse>>();
    window.history.replaceState(null, "", "/app/topics/topic-1?page=2&q=transport");
    const fetchMock = installFetch(async (input) => {
      if (String(input).endsWith("/follow")) return mutation.promise;
      if (String(input).includes("/topics/topic-2?")) return nextTopic.promise;
      return httpResponse({ ...topicResponse(), page: { nextCursor: String(input).includes("cursor=") ? null : "next-page" } });
    });
    const view = render(<TopicDetails topicId="topic-1" />);
    await user.click(await screen.findByRole("button", { name: "Follow topic" }));
    expect(screen.getAllByRole("link", { name: topicStory.title })).toHaveLength(1);
    view.rerender(<TopicDetails topicId="topic-2" />);
    expect(screen.queryByRole("heading", { name: "Clean transport" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Unfollow|Follow) topic$/ })).toBeNull();
    await act(async () => { mutation.resolve(httpResponse({ data: { followed: true } })); });
    await act(async () => { nextTopic.resolve(httpResponse(topicResponse({ topic: { id: "topic-2", name: "Public transit", followed: false }, stories: [], relatedTopics: [] }))); });
    expect(await screen.findByRole("heading", { name: "Public transit" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Follow topic" })).toBeDefined();
    expect(screen.getByText("No related stories match these filters.")).toBeDefined();
    expect(screen.getByText("No related topics are available.")).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("q")).toBe("transport");
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("/topics/topic-2?") && String(input).includes("q=transport"))).toBe(true);
  });

  it("ignores a late response from a previous topic even when the request ignores abort", async () => {
    const oldRead = deferred<ReturnType<typeof httpResponse>>();
    const fetchMock = installFetch(async (input) => String(input).includes("/topics/topic-1?")
      ? oldRead.promise
      : httpResponse(topicResponse({ topic: { id: "topic-2", name: "Public transit", followed: false } })));
    const view = render(<TopicDetails topicId="topic-1" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    view.rerender(<TopicDetails topicId="topic-2" />);
    expect(await screen.findByRole("heading", { name: "Public transit" })).toBeDefined();
    await act(async () => { oldRead.resolve(httpResponse(topicResponse())); });
    expect(screen.getByRole("heading", { name: "Public transit" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Clean transport" })).toBeNull();
  });

  it("preserves related coverage and its provenance", async () => {
    installFetch(async () => httpResponse(topicResponse({ stories: [{ ...topicStory, relatedStories: [{ id: "related-1", title: "Another report", sourceName: "Other publisher", sourceId: "source-2", articleUrl: "https://other.example.test/report" }] }] })));
    render(<TopicDetails topicId="topic-1" />);
    const user = userEvent.setup();
    await user.click(await screen.findByText("Other stories grouped by Discover (1)"));
    const related = screen.getByRole("list", { name: "Other stories grouped by Discover" });
    expect(within(related).getByRole("link", { name: "Another report" }).getAttribute("href")).toBe("/app/articles/related-1");
    expect(within(related).getByRole("link", { name: "Other publisher" }).getAttribute("href")).toBe("/app/sources?q=Other%20publisher#source-source-2");
    expect(within(related).getByRole("link", { name: "Read at source" }).getAttribute("href")).toBe("https://other.example.test/report");
  });
});
