import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { GlobalSearch, GlobalSearchShortcutButton } from "./global-search";

const fetchMock = vi.fn();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("global workspace search", () => {
  it("does not expose an actionable shortcut before hydration", () => {
    expect(renderToString(<GlobalSearchShortcutButton />)).toContain('disabled=""');
  });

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
      expect.objectContaining({ headers: expect.objectContaining({ Accept: "application/json" }) }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("Workspace search is unavailable");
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

  it("preserves the original opener when the shortcut is repeated inside search", async () => {
    const user = userEvent.setup();
    render(<GlobalSearch />);
    const launcher = screen.getByRole("button", { name: /^Search workspace/ });
    await user.click(launcher);
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    input.focus();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(launcher));
  });

  it("does not intercept the shortcut in another editable field", () => {
    render(<><input aria-label="Editor" /><GlobalSearch /></>);
    const input = screen.getByRole("textbox", { name: "Editor" });
    input.focus();
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not intercept the shortcut while editing the open search query", async () => {
    const user = userEvent.setup();
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole("dialog")).toBeDefined();
  });

  it("keeps search focus visible and closes without overlapping form controls", async () => {
    const user = userEvent.setup();
    render(<GlobalSearch />);
    const launcher = screen.getByRole("button", { name: /^Search workspace/ });
    await user.click(launcher);
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    expect(input.className).toContain("focus-visible:ring-inset");
    expect(input.className).not.toContain("focus-visible:ring-0");
    expect(screen.getByRole("button", { name: /^Search$/ }).closest("form")).toBe(screen.getByRole("button", { name: "Close search" }).closest("form"));
    await user.click(screen.getByRole("button", { name: "Close search" }));
    await waitFor(() => expect(document.activeElement).toBe(launcher));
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
    expect(screen.getByRole("status").closest('[aria-busy="true"]')).toBeNull();
    resolveFetch?.({ ok: true, json: async () => ({ data: [], page: { nextCursor: null }, meta: { requestId: "req_test" } }) });

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("No results found for"));
  });

  it("continues an empty intermediate page before reporting a completed empty search", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [], page: { nextCursor: "next" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "test");
    await user.keyboard("{Enter}");
    const more = await screen.findByRole("button", { name: "Load more results" });
    expect(screen.queryByText(/No results found/)).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("More pages are available");
    await user.click(more);
    expect((await screen.findByRole("status")).textContent).toContain("No results found");
  });

  it("preserves the original query cursor while the input is edited", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ id: "one", type: "document", title: "First" }], page: { nextCursor: "next" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ id: "two", type: "document", title: "Second" }], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "planning");
    await user.keyboard("{Enter}");
    await screen.findByRole("link", { name: "First" });
    await user.type(input, "x");
    await user.keyboard("{Backspace}");
    await user.click(screen.getByRole("button", { name: "Load more results" }));
    expect(await screen.findByRole("link", { name: "Second" })).toBeDefined();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/search?q=planning&cursor=next", expect.anything());
  });

  it("keeps the original search open for a modified result click", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [{ id: "one", type: "document", title: "Document" }], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "test");
    await user.keyboard("{Enter}");
    const link = await screen.findByRole("link", { name: "Document" });
    const preventNavigation = (event: MouseEvent) => event.preventDefault();
    document.addEventListener("click", preventNavigation, true);
    fireEvent.click(link, { ctrlKey: true });
    document.removeEventListener("click", preventNavigation, true);
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByRole("link", { name: "Document" })).toBeDefined();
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

  it("keeps the search field usable and cancels loading when the query changes", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(() => new Promise(() => {}));
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "first");
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Searching your workspace...")).toBeDefined();
    expect((input as HTMLInputElement).disabled).toBe(false);
    expect(document.activeElement).toBe(input);
    await user.type(input, "x");
    expect(screen.queryByText("Searching your workspace...")).toBeNull();
    expect((screen.getByRole("button", { name: /^Search$/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("ignores an older search response even when its fetch ignores abort", async () => {
    const user = userEvent.setup();
    let resolveOld!: (response: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => { resolveOld = resolve; });
    fetchMock.mockImplementationOnce(() => oldResponse).mockResolvedValueOnce({ ok: true, json: async () => ({ data: [
      { id: "new-result", type: "article", title: "New synthetic result" },
    ], page: { nextCursor: null } }) });
    render(<GlobalSearch />);

    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "old query");
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Searching your workspace...")).toBeDefined();
    await user.clear(input);
    await user.type(input, "new query");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("link", { name: "New synthetic result" })).toBeDefined();

    await act(async () => resolveOld({ ok: true, json: async () => ({ data: [
      { id: "old-result", type: "article", title: "Old synthetic result" },
    ], page: { nextCursor: null } }) }));
    expect(screen.queryByRole("link", { name: "Old synthetic result" })).toBeNull();
    expect(screen.getByRole("link", { name: "New synthetic result" })).toBeDefined();
  });

  it("returns focus to the search field when the focused submit button becomes disabled", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(() => new Promise(() => {}));
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "source");
    const submit = screen.getByRole("button", { name: "Search" });
    await user.click(submit);
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(input);
  });

  it("keeps focus inside the dialog when retrying a failed search", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 }).mockImplementationOnce(() => new Promise(() => {}));
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    const input = await screen.findByRole("textbox", { name: "Search workspace resources" });
    await user.type(input, "source");
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Searching your workspace...")).toBeDefined();
    expect(document.activeElement).toBe(input);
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

  it.each([".", ".."])("rejects research task %s that would normalize the API path", async (id) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [{ id, type: "research", title: "Unsafe task" }], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "task");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Unsafe task" })).toBeNull();
  });

  it.each([undefined, "", "   ", "task\n1", "\ud800"])("does not create a research link for invalid task ID %s", async (id) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [{ id, type: "research", title: "Invalid task" }], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "task");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Invalid task" })).toBeNull();
  });

  it("groups only returned supported types and preserves document and topic IDs", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [
      { id: "doc/1", type: "document", title: "A document" },
      { id: "topic 2", type: "topic", title: "A topic" },
    ], page: { nextCursor: null } }) });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "source");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Documents" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Topics" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Research" })).toBeNull();
    expect(screen.getByRole("link", { name: "A document" }).getAttribute("href")).toBe("/app/documents/doc%2F1");
    expect(screen.getByRole("link", { name: "A topic" }).getAttribute("href")).toBe("/app/topics/topic%202");
  });

  it.each([[401, "session"], [403, "not permitted"], [429, "rate-limited"]])("reports HTTP %s without inventing results", async (status, message) => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue({ ok: false, status });
    render(<GlobalSearch />);
    await user.click(screen.getByRole("button", { name: /^Search workspace/ }));
    await user.type(await screen.findByRole("textbox", { name: "Search workspace resources" }), "source");
    await user.keyboard("{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain(message);
    expect(screen.queryByRole("list", { name: "Search results" })).toBeNull();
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
