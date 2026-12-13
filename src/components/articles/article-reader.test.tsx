import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArticleReader } from "./article-reader";

const audioMocks = vi.hoisted(() => ({ load: vi.fn(), play: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/audio", () => ({ useAudioPlayer: () => audioMocks, useAudioPlayerActions: () => audioMocks }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const article = {
  id: "article-1",
  title: "A rights-cleared article",
  author: "A named author",
  publisher: "A publisher",
  sourceUrl: "https://publisher.example.test",
  articleUrl: "https://publisher.example.test/original",
  publishedAt: "2026-12-08T10:00:00.000Z",
  retrievedAt: "2026-12-09T10:00:00.000Z",
  content: { kind: "permitted_excerpt", text: "Only the text authorized by the article service is rendered." },
};

function articleResponse(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      article,
      summaries: [{ id: "summary-1", kind: "quick", text: "A summary from the AI service.", origin: "ai_generated", generatedAt: "2026-12-09T11:00:00.000Z" }],
      keyPoints: { items: ["An important point."], origin: "ai_generated" },
      explanation: { text: "An AI-generated explanation.", origin: "ai_generated", generatedAt: "2026-12-09T11:10:00.000Z" },
      savedItemId: null,
      relatedStories: [{ id: "article-related", title: "Related article", sourceName: "Another publisher", articleUrl: "https://another.example.test/story", publishedAt: null }],
      audioUrl: "https://media.example.test/article.mp3",
      ...overrides,
    },
  };
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("article reader", () => {
  it("shows only service-authorized content and clearly labels generated material and provenance", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(articleResponse()));
    render(<ArticleReader articleId="article-1" />);

    expect(await screen.findByRole("heading", { level: 1, name: "A rights-cleared article" })).toBeDefined();
    expect(screen.getByText("By A named author")).toBeDefined();
    expect(screen.getByText("Dec 8, 2026, 10:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Dec 9, 2026, 10:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Permitted excerpt")).toBeDefined();
    const articleText = screen.getByText("Only the text authorized by the article service is rendered.");
    expect(articleText.className).toContain("type-article");
    expect(articleText.getAttribute("dir")).toBe("auto");
    expect(screen.getByText(/This is a permitted excerpt, not the complete article/)).toBeDefined();
    const content = articleText as HTMLDivElement;
    Object.defineProperty(content, "offsetHeight", { configurable: true, value: 1000 });
    let contentTop = window.innerHeight - 500;
    vi.spyOn(content, "getBoundingClientRect").mockImplementation(() => ({ top: contentTop } as DOMRect));
    const readingProgress = screen.getByRole("progressbar", { name: "Reading progress" }) as HTMLProgressElement;
    fireEvent.scroll(window);
    await waitFor(() => expect(readingProgress.value).toBe(50));
    contentTop = window.innerHeight - 1000;
    fireEvent.scroll(window);
    await waitFor(() => expect(readingProgress.value).toBe(100));

    const summary = screen.getByRole("region", { name: "Summary" });
    expect(within(summary).getByRole("heading", { name: /AI-generated summary/ })).toBeDefined();
    expect(within(summary).getByText(/separate from the source’s original content/i)).toBeDefined();
    expect(screen.getByText("AI-generated key points")).toBeDefined();
    expect(screen.getByText("AI-generated explanation")).toBeDefined();
    await user.click(screen.getByText(/Other stories grouped by Discover/));
    expect(screen.getByRole("link", { name: "Related article" }).getAttribute("href")).toBe("/app/articles/article-related");
    expect(screen.getByText(/does not establish independent confirmation of the same claim/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Visit source website" }).getAttribute("href")).toBe("https://publisher.example.test/");
    expect(screen.getByRole("link", { name: "A publisher" }).getAttribute("href")).toBe("/app/sources?q=A%20publisher");
    expect(screen.getByRole("progressbar", { name: "Reading progress" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Open Notes & Highlights" }).getAttribute("href")).toBe("/app/notes?resourceType=article&resourceId=article-1");
  });

  it("uses only the provided audio URL and reads or saves through real links and APIs", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).includes("/api/v1/articles/")) return httpResponse(articleResponse());
      if (init?.method === "POST") return httpResponse({ data: { id: "saved-article" } }, 201);
      return httpResponse(null, 204);
    });
    render(<ArticleReader articleId="article-1" />);
    await screen.findByRole("heading", { level: 1, name: "A rights-cleared article" });

    expect(screen.getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://publisher.example.test/original");
    await user.click(screen.getByRole("button", { name: "Listen" }));
    expect(audioMocks.load).toHaveBeenCalledWith({ url: "https://media.example.test/article.mp3", title: "A rights-cleared article" });
    expect(audioMocks.play).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Save article" }));
    expect(await screen.findByRole("button", { name: "Remove article from saved items" })).toBeDefined();
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ resourceType: "article", resourceId: "article-1" }));
    await user.click(screen.getByRole("button", { name: "Remove article from saved items" }));
    const removeDialog = screen.getByRole("dialog", { name: "Remove article from your library?" });
    expect(within(removeDialog).getByText(/The article itself is not deleted/)).toBeDefined();
    await user.click(within(removeDialog).getByRole("button", { name: "Remove saved article" }));
    await waitFor(() => expect(fetchMock.mock.calls[2][1]?.method).toBe("DELETE"));
    expect(await screen.findByRole("button", { name: "Save article" })).toBeDefined();
  });

  it("does not substitute full article text when the service provides no authorized content", async () => {
    installFetch(async () => httpResponse(articleResponse({ article: { ...article, content: null }, summaries: [], keyPoints: null, explanation: null, relatedStories: [], audioUrl: null })));
    render(<ArticleReader articleId="article-1" />);

    expect(await screen.findByRole("heading", { name: "Article text unavailable" })).toBeDefined();
    expect(screen.getByText(/does not retrieve or reproduce unavailable publisher content/i)).toBeDefined();
    expect(screen.queryByRole("progressbar", { name: "Reading progress" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Listen" })).toBeNull();
    expect(screen.getByText("No summary is available for this article.")).toBeDefined();
  });

  it("shows loading and unavailable states and retries without inventing content", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<ArticleReader articleId="missing-article" />);

    expect(screen.getByRole("status").textContent).toContain("Loading article");
    expect((await screen.findByRole("alert")).textContent).toContain("unavailable or you do not have permission");
    expect(screen.queryByRole("article")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
