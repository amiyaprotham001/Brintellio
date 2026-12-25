import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { SourceDirectory } from "./source-directory";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function directoryResponse(data: unknown[], nextCursor: string | null = null) {
  return { data, page: { nextCursor }, meta: { requestId: "test-directory" } };
}

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

const source = {
  id: "source-1",
  name: "Catalog publisher",
  type: "News publisher",
  domain: "publisher.example.test",
  identifyingInformation: "Regional reporting organization.",
  homepageUrl: "https://publisher.example.test",
  reliability: { label: "Catalog notes", value: "Publisher-reported", methodology: "Supplied by catalog record", assessedAt: "2026-12-10T00:00:00.000Z" },
  recentContent: [{
    id: "article-1",
    title: "A source-catalog story",
    sourceId: "source-1",
    sourceName: "Catalog publisher",
    publishedAt: null,
    retrievedAt: "2026-12-11T00:00:00.000Z",
    freshnessLabel: "Recently found",
    sourceUrl: "https://publisher.example.test",
    articleUrl: "https://publisher.example.test/article-1",
    topicId: "topic-1",
    topicName: "Topic reference",
  }],
};

describe("source directory", () => {
  it("rejects malformed mocked recent content rather than reporting it as empty", async () => {
    installFetch(async () => httpResponse(directoryResponse([{ ...source, recentContent: {} }])));
    render(<SourceDirectory />);
    expect((await screen.findByRole("alert")).textContent).toContain("unreadable response");
    expect(screen.queryByText("No recent content available.")).toBeNull();
  });

  it("distinguishes a mocked empty page with a cursor from a final empty result", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => httpResponse(String(input).includes("cursor=") ? directoryResponse([source]) : directoryResponse([], "next")));
    render(<SourceDirectory />);
    expect(await screen.findByText("No sources on this page. More results may be available.")).toBeDefined();
    expect(screen.queryByText("No sources match this search.")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Load more sources" }));
    expect(await screen.findByRole("heading", { name: "Catalog publisher" })).toBeDefined();
  });

  it("reports a mocked cursor loop without claiming no sources match", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(directoryResponse([], "same")));
    render(<SourceDirectory />);
    await user.click(await screen.findByRole("button", { name: "Load more sources" }));
    expect((await screen.findByRole("alert")).textContent).toContain("repeated pagination cursor");
    expect(screen.queryByText("No sources match this search.")).toBeNull();
  });

  it("does not retain unrelated sources when a different filter page fails", async () => {
    window.history.replaceState(null, "", "/app/sources?q=old&page=2");
    installFetch(async (input) => {
      const url = new URL(String(input), "https://brintellio.example.test");
      if (url.searchParams.get("q") === "new") return httpResponse({}, 503);
      return httpResponse(directoryResponse([{ ...source, id: url.searchParams.has("cursor") ? "old-2" : "old-1", name: url.searchParams.has("cursor") ? "Old second source" : "Old first source" }], url.searchParams.has("cursor") ? null : "next"));
    });
    render(<SourceDirectory />);
    expect(await screen.findByRole("heading", { name: "Old second source" })).toBeDefined();
    await act(async () => { window.history.pushState(null, "", "/app/sources?q=new&page=2"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Old first source" })).toBeNull();
  });

  it("does not display numeric source trust scores without a verified methodology and API", async () => {
    installFetch(async () => httpResponse(directoryResponse([{ ...source, reliability: { label: "Trust score", value: "98/100", methodology: "Catalog supplied", assessedAt: null } }])));
    render(<SourceDirectory />);
    expect(await screen.findByText(/Numeric reliability scores are not shown/)).toBeDefined();
    expect(screen.queryByText(/98\/100/)).toBeNull();
  });

  it("shows provided identifying and reliability metadata without manufacturing absent fields", async () => {
    installFetch(async () => httpResponse(directoryResponse([source])));
    render(<SourceDirectory />);

    const sourceHeading = await screen.findByRole("heading", { name: "Catalog publisher" });
    const card = sourceHeading.closest("article");
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText("News publisher")).toBeDefined();
    expect(within(card as HTMLElement).getByText("publisher.example.test")).toBeDefined();
    expect(within(card as HTMLElement).getByText("Catalog notes")).toBeDefined();
    expect(within(card as HTMLElement).getByText(/no independent assessment is implied/i)).toBeDefined();
    expect(within(card as HTMLElement).getByText((_, element) => element?.tagName === "DD" && element.textContent === "not provided")).toBeDefined();
    expect(within(card as HTMLElement).getByText("Dec 11, 2026, 12:00 AM UTC")).toBeDefined();
    expect(within(card as HTMLElement).getByText("Freshness: Recently found")).toBeDefined();
    expect(within(card as HTMLElement).getByRole("link", { name: "Visit source website (publisher.example.test)" }).getAttribute("href")).toBe("https://publisher.example.test/");
    expect(within(card as HTMLElement).getByRole("link", { name: "Read original" }).getAttribute("href")).toBe("https://publisher.example.test/article-1");
    expect(within(card as HTMLElement).getAllByRole("link", { name: "Catalog publisher" })[0].getAttribute("href")).toBe("/app/sources?q=Catalog%20publisher#source-source-1");
    expect(within(card as HTMLElement).getByRole("link", { name: "Topic: Topic reference" }).getAttribute("href")).toBe("/app/topics/topic-1");
  });

  it("supports source search/type filters and prefilled navigation queries", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(directoryResponse([])));
    window.history.replaceState(null, "", "/app/sources?q=Publisher");
    render(<SourceDirectory />);
    await screen.findByText("No sources match this search.");
    expect((screen.getByLabelText("Search sources") as HTMLInputElement).value).toBe("Publisher");
    await user.type(screen.getByLabelText("Source type"), "academic");
    await user.click(screen.getByRole("button", { name: "Search sources" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const url = new URL(String(fetchMock.mock.calls[1][0]), "https://brintellio.example.test");
    expect(url.searchParams.get("q")).toBe("Publisher");
    expect(url.searchParams.get("type")).toBe("academic");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const cleared = new URL(String(fetchMock.mock.calls[2][0]), "https://brintellio.example.test");
    expect(cleared.searchParams.has("q")).toBe(false);
    expect(cleared.searchParams.has("type")).toBe(false);
    expect((screen.getByLabelText("Search sources") as HTMLInputElement).value).toBe("");
  });

  it("paginates sources and shows explicit empty metadata states", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => {
      if (String(input).includes("cursor=")) return httpResponse(directoryResponse([{ id: "source-2", name: "Second source", recentContent: [] }]));
      return httpResponse(directoryResponse([{ id: "source-1", name: "First source", recentContent: [] }], "next-source"));
    });
    render(<SourceDirectory />);

    const first = await screen.findByRole("heading", { name: "First source" });
    const firstCard = first.closest("article");
    expect(firstCard).not.toBeNull();
    expect(within(firstCard as HTMLElement).getByText("Source type not provided")).toBeDefined();
    expect(within(firstCard as HTMLElement).getByText("Domain not provided")).toBeDefined();
    expect(within(firstCard as HTMLElement).getByText("No reliability metadata available.")).toBeDefined();
    expect(within(firstCard as HTMLElement).getByText("No recent content available.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more sources" }));
    expect(await screen.findByRole("heading", { name: "Second source" })).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");
  });

  it("shows unavailable catalog state rather than fictional sources", async () => {
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<SourceDirectory />);

    expect((await screen.findByRole("alert")).textContent).toContain("source directory is unavailable");
    expect(screen.queryByRole("article")).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("decodes source fragments safely and labels the actual website host", async () => {
    const scrollIntoView = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => httpResponse(directoryResponse([{ ...source, id: "id /% café", domain: "catalog.example.test", homepageUrl: "https://actual.example.test/" }]))));
    window.history.replaceState(null, "", "/app/sources#source-id%20%2F%25%20caf%C3%A9");
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      render(<SourceDirectory />);
      await screen.findByRole("heading", { name: "Catalog publisher" });
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" }));
      expect(screen.getByRole("link", { name: "Visit source website (actual.example.test)" }).getAttribute("href")).toBe("https://actual.example.test/");
      expect(screen.getByText("catalog.example.test")).toBeDefined();
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("ignores malformed fragments and shows genuine empty results", async () => {
    window.history.replaceState(null, "", "/app/sources#source-%E0%A4%A");
    installFetch(async () => httpResponse(directoryResponse([])));
    render(<SourceDirectory />);
    expect(await screen.findByText("No sources match this search.")).toBeDefined();
    expect(screen.queryByRole("article")).toBeNull();
  });
});
