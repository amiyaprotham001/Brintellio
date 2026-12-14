import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotesHighlights } from "./notes-highlights";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

const collection = { id: "collection-1", name: "Reports" };
const note = {
  id: "annotation-1",
  kind: "note",
  title: "Budget note",
  body: "Check the second-year estimate.",
  highlightedText: null,
  resource: { type: "article", id: "article-1", title: "Budget analysis" },
  sourceReference: { pageNumber: null, pageReference: "Section 3", locator: "paragraph:2" },
  collectionId: "collection-1",
  collectionName: "Reports",
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-11T10:00:00.000Z",
  actions: { edit: true, delete: true, move: true },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function listResponse(annotations: unknown[] = [note]) {
  return { data: { annotations, collections: [collection], capabilities: { createNote: true, createHighlight: true, associateCollection: true } }, page: { nextCursor: null } };
}

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Notes and Highlights", () => {
  it("reports unavailable persistence instead of claiming browser synchronization", async () => {
    installFetch(async () => httpResponse({}, 404));
    render(<NotesHighlights />);

    expect(await screen.findByText(/notes and highlights service or requested resource is unavailable/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "New note" })).toBeNull();
    expect(screen.getByText(/does not store notes in the browser or claim synchronization/)).toBeDefined();
  });

  it("renders linked source and exact source/page references, then filters through the API", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse(listResponse()));
    render(<NotesHighlights />);

    expect(await screen.findByRole("heading", { name: "Budget note" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Budget analysis" }).getAttribute("href")).toBe("/app/articles/article-1");
    expect(screen.getByText("Source reference: Section 3 · paragraph:2")).toBeDefined();
    expect(screen.getByText("Annotation · authorship not provided")).toBeDefined();
    expect(screen.getByText(/Authorship is shown only when provided/)).toBeDefined();
    await user.type(screen.getByRole("searchbox", { name: "Search notes and highlights" }), "budget");
    await user.selectOptions(screen.getByRole("combobox", { name: "Kind" }), "note");
    await user.selectOptions(screen.getByRole("combobox", { name: "Source type" }), "article");
    await user.selectOptions(screen.getByRole("combobox", { name: "Collection" }), "collection-1");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "oldest");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/annotations?q=budget&kind=note&resourceType=article&collectionId=collection-1&sort=oldest")).toBe(true));
  });

  it("labels user and AI text only when the service provides an origin", async () => {
    installFetch(async () => httpResponse(listResponse([
      { ...note, id: "user-note", title: "My note", origin: "user" },
      { ...note, id: "ai-note", title: "AI note", origin: "ai" },
      { ...note, id: "unknown-note", title: "Unknown note", origin: "other" },
    ])));
    render(<NotesHighlights />);
    expect(await screen.findByText("User-written note")).toBeDefined();
    expect(screen.getByText("AI-generated annotation")).toBeDefined();
    expect(screen.getByText("Annotation · authorship not provided")).toBeDefined();
  });

  it("validates and creates a highlight using a selected accessible source and explicit page reference", async () => {
    const user = userEvent.setup();
    let items: unknown[] = [];
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/annotations?") return httpResponse(listResponse(items));
      if (String(input).startsWith("/api/v1/annotations/resources?")) return httpResponse({ data: [{ id: "article-1", type: "article", title: "Budget analysis" }], page: { nextCursor: null } });
      if (String(input) === "/api/v1/annotations" && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        const created = { ...note, id: "highlight-1", kind: "highlight", title: body.title, body: body.body, highlightedText: body.highlightedText, resource: { ...body.resource, title: "Budget analysis" }, sourceReference: body.sourceReference, collectionId: body.collectionId, collectionName: body.collectionId ? "Reports" : null };
        items = [created];
        return httpResponse({ data: created }, 201);
      }
      return httpResponse({}, 404);
    });
    render(<NotesHighlights initialResource={{ type: "article", id: "article-1" }} />);

    await user.click(await screen.findByRole("button", { name: "New highlight" }));
    const dialog = screen.getByRole("dialog", { name: "Create highlight" });
    await user.click(within(dialog).getByRole("button", { name: "Save highlight" }));
    expect(await within(dialog).findByText("Choose an accessible article or document.")).toBeDefined();
    expect(within(dialog).getByText("Add the exact text to highlight.")).toBeDefined();
    expect(within(dialog).getByText("Add a page, section reference, or source locator for this highlight.")).toBeDefined();
    const highlightInput = within(dialog).getByRole("textbox", { name: /Highlighted text/ });
    expect(highlightInput.getAttribute("aria-describedby")).toBe("annotation-highlight-error");
    expect(within(dialog).getByRole("textbox", { name: "Search accessible sources" }).getAttribute("aria-describedby")).toBe("annotation-resource-error");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Find source" }));
    await user.click(await within(dialog).findByRole("button", { name: /Budget analysis/ }));
    expect(within(dialog).queryByText("Choose an accessible article or document.")).toBeNull();
    expect(within(dialog).queryByText("Choose an accessible article or document.")).toBeNull();
    await user.type(within(dialog).getByPlaceholderText("Paste the exact text selected from the source"), "Investment grew by 12%.");
    await user.type(within(dialog).getByPlaceholderText("For documents"), "3");
    await user.type(within(dialog).getByPlaceholderText("A source-provided section or paragraph locator"), "paragraph:7");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Collection" }), "collection-1");
    await user.click(within(dialog).getByRole("button", { name: "Save highlight" }));

    expect(await screen.findByText("Investment grew by 12%.")).toBeDefined();
    expect(screen.getByText("Source reference: Page 3 · paragraph:7")).toBeDefined();
    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/annotations" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ kind: "highlight", highlightedText: "Investment grew by 12%.", resource: { type: "article", id: "article-1" }, sourceReference: { pageNumber: 3, locator: "paragraph:7" }, collectionId: "collection-1" });
  });

  it("prefills source references passed from the document viewer", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(listResponse([])));
    render(<NotesHighlights initialResource={{ type: "document", id: "document-1" }} initialReference={{ pageNumber: 8, pageReference: "Page 8, section 2", locator: null }} />);

    await user.click(await screen.findByRole("button", { name: "New highlight" }));
    const dialog = screen.getByRole("dialog", { name: "Create highlight" });
    expect(within(dialog).getByPlaceholderText("For documents")).toHaveProperty("value", "8");
    expect(within(dialog).getByPlaceholderText("For example, page or section")).toHaveProperty("value", "Page 8, section 2");
  });

  it("does not carry a document reference onto a different selected source", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => String(input).startsWith("/api/v1/annotations/resources?")
      ? httpResponse({ data: [{ id: "document-2", type: "document", title: "Other report" }], page: { nextCursor: null } })
      : httpResponse(listResponse([])));
    render(<NotesHighlights initialResource={{ type: "document", id: "document-1" }} initialReference={{ pageNumber: 8, pageReference: "Page 8", locator: null }} />);

    await user.click(await screen.findByRole("button", { name: "New highlight" }));
    const dialog = screen.getByRole("dialog", { name: "Create highlight" });
    await user.click(within(dialog).getByRole("button", { name: "Find source" }));
    await user.click(await within(dialog).findByRole("button", { name: /Other report/ }));
    expect(within(dialog).getByPlaceholderText("For documents")).toHaveProperty("value", "");
    expect(within(dialog).getByPlaceholderText("For example, page or section")).toHaveProperty("value", "");
  });

  it("retains a draft and reports an unconfirmed mutation without claiming it failed to save", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => init?.method === "PATCH" ? httpResponse({}, 500) : httpResponse(listResponse()));
    render(<NotesHighlights />);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit note" });
    await user.type(within(dialog).getByPlaceholderText("Write a personal note"), " Additional context.");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByText(/outcome could not be confirmed/)).toBeDefined();
    expect(within(dialog).getByPlaceholderText("Write a personal note")).toHaveProperty("value", "Check the second-year estimate. Additional context.");
    expect(within(dialog).queryByText(/No changes were saved/)).toBeNull();
  });

  it("distinguishes denied access from an empty library", async () => {
    installFetch(async () => httpResponse({}, 403));
    render(<NotesHighlights />);

    expect(await screen.findByText(/do not have permission/)).toBeDefined();
    expect(screen.queryByText("No notes or highlights found")).toBeNull();
    expect(screen.queryByRole("button", { name: "New note" })).toBeNull();
  });

  it("shows document references and only offers advertised actions", async () => {
    const highlight = { ...note, kind: "highlight", highlightedText: "A saved excerpt.", resource: { type: "document", id: "document-1", title: "Annual report" }, sourceReference: { pageNumber: 8, pageReference: "Section 2", locator: "paragraph:4" }, actions: { edit: false, delete: false, move: false } };
    installFetch(async () => httpResponse({ data: { annotations: [highlight], collections: [collection], capabilities: { createNote: false, createHighlight: false, associateCollection: false } }, page: { nextCursor: null } }));
    render(<NotesHighlights />);

    expect(await screen.findByText("A saved excerpt.")).toBeDefined();
    expect(screen.getByText("Saved excerpt")).toBeDefined();
    expect(screen.getByText("Source reference: Page 8 · Section 2 · paragraph:4")).toBeDefined();
    expect(screen.getByRole("link", { name: "Annual report" }).getAttribute("href")).toBe("/app/documents/document-1");
    expect(screen.queryByRole("button", { name: /^(New|Edit|Delete)/ })).toBeNull();
    expect(screen.queryByRole("combobox", { name: /Move highlight/ })).toBeNull();
  });

  it("reports an empty source search without fabricating a selectable source", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => String(input).startsWith("/api/v1/annotations/resources?") ? httpResponse({ data: [], page: { nextCursor: null } }) : httpResponse(listResponse([])));
    render(<NotesHighlights />);

    await user.click(await screen.findByRole("button", { name: "New note" }));
    const dialog = screen.getByRole("dialog", { name: "Create note" });
    await user.click(within(dialog).getByRole("button", { name: "Find source" }));
    expect(await within(dialog).findByText("No accessible sources matched this search.")).toBeDefined();
    expect(within(dialog).queryByRole("group", { name: "Accessible sources" })).toBeNull();
  });

  it("edits note content without resubmitting or changing the source reference", async () => {
    const user = userEvent.setup();
    let current: typeof note = note;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/annotations?") return httpResponse(listResponse([current]));
      if (String(input) === "/api/v1/annotations/annotation-1" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        current = { ...current, title: body.title, body: body.body, updatedAt: "2026-12-12T10:00:00.000Z" };
        return httpResponse({ data: current });
      }
      return httpResponse({}, 404);
    });
    render(<NotesHighlights />);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog", { name: "Edit note" });
    const noteInput = within(dialog).getByPlaceholderText("Write a personal note");
    await user.clear(noteInput);
    await user.type(noteInput, "Revised estimate checked.");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Revised estimate checked.")).toBeDefined();
    expect(screen.getByText("Source reference: Section 3 · paragraph:2")).toBeDefined();
    const patch = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/annotations/annotation-1" && init?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ title: "Budget note", body: "Revised estimate checked." });
    expect(JSON.parse(String(patch?.[1]?.body))).not.toHaveProperty("sourceReference");
  });

  it("confirms unsaved edits before discarding and confirms deletion separately", async () => {
    const user = userEvent.setup();
    let items: unknown[] = [note];
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/annotations?") return httpResponse(listResponse(items));
      if (String(input) === "/api/v1/annotations/annotation-1" && init?.method === "DELETE") {
        items = [];
        return { ok: true, status: 204 };
      }
      return httpResponse({}, 404);
    });
    render(<NotesHighlights />);

    await user.click(await screen.findByRole("button", { name: "New note" }));
    const editor = screen.getByRole("dialog", { name: "Create note" });
    await user.type(within(editor).getByPlaceholderText("Note title"), "Unsaved thought");
    await user.click(within(editor).getByRole("button", { name: "Cancel" }));
    const discard = screen.getByRole("dialog", { name: "Discard unsaved changes?" });
    await user.click(within(discard).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("dialog", { name: "Create note" })).toBeDefined();
    await user.click(within(editor).getByRole("button", { name: "Cancel" }));
    await user.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard changes" }));

    await user.click(await screen.findByRole("button", { name: "Delete note: Budget note" }));
    const confirmDelete = screen.getByRole("dialog", { name: "Delete note?" });
    await user.click(within(confirmDelete).getByRole("button", { name: "Delete annotation" }));
    expect(await screen.findByText(/No notes or highlights found/)).toBeDefined();
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/annotations/annotation-1" && init?.method === "DELETE")).toBe(true);
  });

  it("confirms before following an in-app link with unsaved draft edits", async () => {
    const user = userEvent.setup();
    navigation.push.mockClear();
    window.history.replaceState(null, "", "/app/notes");
    installFetch(async () => httpResponse(listResponse([note])));
    render(<NotesHighlights />);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const editor = screen.getByRole("dialog", { name: "Edit note" });
    await user.type(within(editor).getByPlaceholderText("Write a personal note"), " More context.");
    await user.click(within(editor).getByRole("link", { name: "Budget analysis" }));
    expect(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).toBeDefined();
    expect(navigation.push).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard changes" }));
    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/app/articles/article-1"));
  });
});
