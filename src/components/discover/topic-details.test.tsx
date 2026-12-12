import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("topic details", () => {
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

    expect((await screen.findByRole("alert")).textContent).toContain("Topic details are not connected yet");
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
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
});
