import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalSearch, GlobalSearchShortcutButton } from "./global-search";

const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("global workspace search", () => {
  it("lets the overview open the same global command dialog", async () => {
    const user = userEvent.setup();
    render(<><GlobalSearch /><GlobalSearchShortcutButton label="Search this workspace" showHint={false} /></>);

    await user.click(screen.getByRole("button", { name: "Search this workspace" }));
    expect(await screen.findByRole("dialog")).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Search workspace resources" })).toBeDefined();
  });

  it("opens with the keyboard shortcut and reports an unavailable API without inventing results", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    render(<GlobalSearch />);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "climate policy");
    await user.keyboard("{Enter}");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/search?q=climate+policy",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("Workspace search is not connected yet");
    expect(screen.queryByRole("list", { name: "Search results" })).toBeNull();
  });

  it("supports Command+K and restores focus to the launcher after Escape", async () => {
    const user = userEvent.setup();
    render(<GlobalSearch />);
    const launcher = screen.getByRole("button", { name: /^Search workspace/ });

    await user.click(launcher);
    expect(await screen.findByRole("dialog")).toBeDefined();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(launcher));

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(await screen.findByRole("dialog")).toBeDefined();
  });

  it("announces loading and a genuine empty response from the documented contract", async () => {
    const user = userEvent.setup();
    let resolveFetch: ((value: unknown) => void) | undefined;
    fetchMock.mockImplementation(() => new Promise((resolve) => { resolveFetch = resolve; }));
    render(<GlobalSearch />);

    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "astronomy");
    await user.keyboard("{Enter}");

    expect(screen.getByRole("status").textContent).toContain("Searching your workspace");
    resolveFetch?.({ ok: true, json: async () => ({ data: [], page: { nextCursor: null }, meta: { requestId: "req_test" } }) });

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("No results found for"));
  });

  it("opens a search result using its authorized resource route", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [
      { id: "article/1", type: "article", title: "A source-backed article", snippet: "Article excerpt" },
    ], page: { nextCursor: null } }) });
    render(<GlobalSearch />);

    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "climate");
    await user.keyboard("{Enter}");

    const result = await screen.findByRole("link", { name: "A source-backed article" });
    expect(result.getAttribute("href")).toBe("/app/articles/article%2F1");
    const preventNavigation = (event: MouseEvent) => event.preventDefault();
    document.addEventListener("click", preventNavigation, true);
    await user.click(result);
    document.removeEventListener("click", preventNavigation, true);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Search workspace/ })));
  });

  it("opens the selected research task from search results", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [
      { id: "task/1", type: "research", title: "Review research task" },
    ], page: { nextCursor: null } }) });
    render(<GlobalSearch />);

    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "research");
    await user.keyboard("{Enter}");

    const result = await screen.findByRole("link", { name: "Review research task" });
    expect(result.getAttribute("href")).toBe("/app/research?taskId=task%2F1");
  });

  it("loads additional contract pages and retains results when a page can be retried", async () => {
    const user = userEvent.setup();
    let nextPageAttempts = 0;
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input).includes("cursor=next-page")) {
        nextPageAttempts += 1;
        if (nextPageAttempts === 1) return { ok: false, status: 503 };
        return { ok: true, json: async () => ({ data: [{ id: "doc-2", type: "document", title: "Second result" }], page: { nextCursor: null } }) };
      }
      return { ok: true, json: async () => ({ data: [{ id: "doc-1", type: "document", title: "First result" }], page: { nextCursor: "next-page" } }) };
    });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "planning");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("link", { name: "First result" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Load more results" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Search could not be completed");
    expect(screen.getByRole("link", { name: "First result" })).toBeDefined();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/search?q=planning&cursor=next-page", expect.anything());

    await user.click(screen.getByRole("button", { name: "Retry loading more results" }));
    expect(await screen.findByRole("link", { name: "Second result" })).toBeDefined();
    expect(screen.getByRole("link", { name: "First result" })).toBeDefined();
  });
});
