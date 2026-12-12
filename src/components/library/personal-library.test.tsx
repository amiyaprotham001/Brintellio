import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalLibrary } from "./personal-library";

const collection = { id: "collection-1", name: "Reading list", itemCount: 1, updatedAt: "2026-12-10T12:00:00.000Z", actions: { rename: true } };
const savedItem = { id: "save-1", resourceType: "article", resourceId: "article-1", title: "An authorized article", description: "A short authorized summary.", savedAt: "2026-12-10T12:00:00.000Z", collectionId: "collection-1", collectionName: "Reading list", actions: { move: true, remove: true } };

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function listResponse(items = [savedItem], collections = [collection], createCollection = true) {
  return { data: { items, collections, capabilities: { createCollection } }, page: { nextCursor: null } };
}

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("personal library", () => {
  it("loads only backend saved resources and shows an honest empty state", async () => {
    const fetchMock = installFetch(async () => httpResponse(listResponse([], [], false)));
    render(<PersonalLibrary />);

    expect(await screen.findByRole("region", { name: "Your library is ready for its first save" })).toBeDefined();
    expect(screen.getByText(/Nothing is pre-filled/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Notes & Highlights" }).getAttribute("href")).toBe("/app/notes");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/library?");
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Accept: "application/json" });
  });

  it("searches and filters using the library API, then renders returned private resources", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/library?") return httpResponse(listResponse());
      return httpResponse(listResponse());
    });
    render(<PersonalLibrary />);

    expect(await screen.findByRole("link", { name: "An authorized article" })).toBeDefined();
    expect(screen.getByText("A short authorized summary.")).toBeDefined();
    await user.type(screen.getByRole("searchbox", { name: "Search saved items" }), "quarterly report");
    await user.selectOptions(screen.getByRole("combobox", { name: "Resource type" }), "document");
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "title");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/library?q=quarterly+report&type=document&sort=title")).toBe(true));
    expect(screen.getByRole("link", { name: "An authorized article" }).getAttribute("href")).toBe("/app/articles/article-1");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/library?")).toBe(true));
    expect((screen.getByRole("combobox", { name: "Resource type" }) as HTMLSelectElement).value).toBe("all");
    expect((screen.getByRole("combobox", { name: "Sort by" }) as HTMLSelectElement).value).toBe("recent");
  });

  it("creates and renames collections only after successful API responses", async () => {
    const user = userEvent.setup();
    let currentCollection = { ...collection, itemCount: 0 };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/library?") return httpResponse(listResponse([], [currentCollection]));
      if (String(input) === "/api/v1/library/collections" && init?.method === "POST") {
        currentCollection = { id: "collection-2", name: "Field notes", itemCount: 0, updatedAt: "2026-12-10T12:00:00.000Z", actions: { rename: true } };
        return httpResponse({ data: currentCollection }, 201);
      }
      if (String(input) === "/api/v1/library/collections/collection-2" && init?.method === "PATCH") {
        currentCollection = { ...currentCollection, name: "Research notes" };
        return httpResponse({ data: currentCollection });
      }
      return httpResponse({}, 404);
    });
    render(<PersonalLibrary />);

    await screen.findByRole("heading", { name: "Personal Library" });
    await user.type(screen.getByRole("textbox", { name: "Create collection" }), "Field notes");
    await user.click(screen.getByRole("button", { name: "Create collection" }));
    const collectionLink = await screen.findByRole("link", { name: /Field notes/ });
    expect(collectionLink.getAttribute("href")).toBe("/app/library/collections/collection-2");
    await user.click(screen.getByRole("button", { name: "Rename Field notes" }));
    const form = screen.getByRole("form", { name: "Rename collection form" });
    await user.clear(within(form).getByRole("textbox"));
    await user.type(within(form).getByRole("textbox"), "Research notes");
    await user.click(within(form).getByRole("button", { name: "Save name" }));

    expect(await screen.findByRole("link", { name: /Research notes/ })).toBeDefined();
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/library/collections" && init?.method === "POST")).toBe(true);
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/library/collections/collection-2" && init?.method === "PATCH")).toBe(true);
  });

  it("shows collection details and only moves or removes items after advertised actions succeed", async () => {
    const user = userEvent.setup();
    let moved = false;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input).startsWith("/api/v1/library/collections/collection-1?")) {
        const item = moved ? { ...savedItem, collectionId: null, collectionName: null } : savedItem;
        return httpResponse({ data: { collection, items: moved ? [] : [item], collections: [collection], capabilities: { createCollection: true } }, page: { nextCursor: null } });
      }
      if (String(input) === "/api/v1/library/saved-items/save-1" && init?.method === "PATCH") {
        moved = true;
        return httpResponse({ data: { ...savedItem, collectionId: null, collectionName: null } });
      }
      return httpResponse({}, 404);
    });
    render(<PersonalLibrary collectionId="collection-1" />);

    expect(await screen.findByRole("heading", { name: "Reading list" })).toBeDefined();
    expect(screen.getByRole("link", { name: "An authorized article" }).getAttribute("href")).toBe("/app/articles/article-1");
    await user.selectOptions(screen.getByRole("combobox", { name: "Move An authorized article to a collection" }), "");
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/library/saved-items/save-1" && init?.method === "PATCH")).toBe(true));
    expect(JSON.parse(String(fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/library/saved-items/save-1" && init?.method === "PATCH")?.[1]?.body))).toEqual({ collectionId: null });
    expect(await screen.findByRole("region", { name: "This collection is empty" })).toBeDefined();
  });

  it("requires confirmation before removing a saved item", async () => {
    const user = userEvent.setup();
    let removed = false;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/library?") return httpResponse(listResponse(removed ? [] : [savedItem]));
      if (String(input) === "/api/v1/library/saved-items/save-1" && init?.method === "DELETE") {
        removed = true;
        return { ok: true, status: 204 };
      }
      return httpResponse({}, 404);
    });
    render(<PersonalLibrary />);

    await user.click(await screen.findByRole("button", { name: "Remove An authorized article from library" }));
    const dialog = screen.getByRole("dialog", { name: "Remove saved item?" });
    expect(within(dialog).getByText(/The original resource is not deleted/)).toBeDefined();
    await user.click(within(dialog).getByRole("button", { name: "Remove saved item" }));

    expect(await screen.findByRole("region", { name: "Your library is ready for its first save" })).toBeDefined();
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/library/saved-items/save-1" && init?.method === "DELETE")).toBe(true);
  });

  it("does not reveal whether an inaccessible collection exists", async () => {
    installFetch(async () => httpResponse({}, 404));
    render(<PersonalLibrary collectionId="foreign-id" />);
    expect(await screen.findByText("This collection could not be found or you do not have permission to view it.")).toBeDefined();
    expect(screen.queryByText("An authorized article")).toBeNull();
  });

  it("keeps loaded saved items visible and retries a failed later page", async () => {
    const user = userEvent.setup();
    let nextPageAttempts = 0;
    installFetch(async (input) => {
      if (String(input).includes("cursor=next")) {
        nextPageAttempts += 1;
        if (nextPageAttempts === 1) return httpResponse({}, 500);
        return httpResponse({ ...listResponse([{ ...savedItem, id: "save-2", title: "Second saved item" }]), page: { nextCursor: null } });
      }
      return httpResponse({ ...listResponse(), page: { nextCursor: "next" } });
    });
    render(<PersonalLibrary />);

    expect(await screen.findByRole("link", { name: "An authorized article" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more saved items" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The next page could not be loaded");
    expect(screen.getByRole("link", { name: "An authorized article" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Retry loading saved items" }));
    expect(await screen.findByRole("link", { name: "Second saved item" })).toBeDefined();
  });
});
