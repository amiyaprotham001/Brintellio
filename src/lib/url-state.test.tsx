import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fetchCursorPages, parseUrlPage, setUrlPage, useBrowserUrlState } from "./url-state";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function UrlStateProbe() {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  return <div>
    <output>{ready ? search : "waiting"}</output>
    <button type="button" onClick={() => {
      const params = new URLSearchParams(search);
      params.set("q", "new query");
      writeSearchParams(params);
    }}>Apply query</button>
  </div>;
}

describe("browser URL state", () => {
  it("reads direct query entry, writes same-route history, and restores state on popstate", async () => {
    window.history.replaceState(null, "", "/app/discover?q=climate");
    render(<UrlStateProbe />);
    expect(await screen.findByText("?q=climate")).toBeDefined();

    screen.getByRole("button", { name: "Apply query" }).click();
    expect(window.location.pathname).toBe("/app/discover");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("new query");

    window.history.replaceState(null, "", "/app/discover?q=restored");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByText("?q=restored")).toBeDefined();
  });

  it("validates page numbers and builds bounded cursor page chains", async () => {
    expect(parseUrlPage("")).toEqual({ page: 1, needsCorrection: false });
    expect(parseUrlPage("?page=3")).toEqual({ page: 3, needsCorrection: false });
    expect(parseUrlPage("?page=0").needsCorrection).toBe(true);
    expect(parseUrlPage("?page=21").needsCorrection).toBe(true);
    const params = new URLSearchParams("q=climate");
    setUrlPage(params, 2);
    expect(params.toString()).toBe("q=climate&page=2");
    setUrlPage(params, 1);
    expect(params.toString()).toBe("q=climate");

    const cursors: Array<string | null> = [];
    const result = await fetchCursorPages(3, async (cursor) => {
      cursors.push(cursor);
      const pageNumber = cursors.length;
      return { items: [pageNumber], nextCursor: pageNumber < 3 ? `cursor-${pageNumber}` : null };
    }, (current, incoming) => ({ items: [...current.items, ...incoming.items], nextCursor: incoming.nextCursor }));

    expect(cursors).toEqual([null, "cursor-1", "cursor-2"]);
    expect(result).toEqual({ result: { items: [1, 2, 3], nextCursor: null }, loadedPages: 3, cursorLoop: false });
  });

  it("identifies a repeated service cursor without fetching it indefinitely", async () => {
    const cursors: Array<string | null> = [];
    const result = await fetchCursorPages(3, async (cursor) => {
      cursors.push(cursor);
      return { items: [cursor], nextCursor: "same" };
    }, (current, incoming) => ({ items: [...current.items, ...incoming.items], nextCursor: incoming.nextCursor }));
    expect(cursors).toEqual([null, "same"]);
    expect(result.loadedPages).toBe(2);
    expect(result.cursorLoop).toBe(true);
  });
});
