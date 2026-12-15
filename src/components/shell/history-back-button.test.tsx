import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryBackButton } from "./history-back-button";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a {...props} href={href} onClick={(event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (!event.defaultPrevented) {
      event.preventDefault();
      navigate(href);
    }
  }} />,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

function historyEntries(previousUrl?: string) {
  const current = { index: previousUrl ? 1 : 0, url: window.location.href };
  vi.stubGlobal("navigation", {
    currentEntry: current,
    entries: () => previousUrl ? [{ index: 0, url: previousUrl }, current] : [current],
  });
}

describe("history back control", () => {
  it.each(["/app/articles/article-1", "/app/topics/topic-1"])("falls back to Discover on direct entry at %s without carrying query state", async (path) => {
    window.history.replaceState(null, "", `${path}?returnTo=https%3A%2F%2Fevil.test&private=secret#private`);
    historyEntries();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);

    expect(screen.getByRole("link", { name: "Discover" }).getAttribute("href")).toBe("/app/discover");
    expect(screen.getByRole("link", { name: "Back" }).getAttribute("href")).toBe("/app/discover");
    await userEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/app/discover");
  });

  it.each(["https://external.test/app/discover", `${window.location.origin}/login`, `${window.location.origin}/application`])("does not go back to an external or non-app entry: %s", async (previous) => {
    historyEntries(previous);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await userEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/app/discover");
  });

  it("falls back when the browser cannot inspect history", async () => {
    vi.stubGlobal("navigation", undefined);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await userEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/app/discover");
  });

  it.each(["missing URL", "stale current entry", "inaccessible entries"])("falls back for %s", async (condition) => {
    const current = { index: 1, url: condition === "stale current entry" ? `${window.location.origin}/app/other` : window.location.href };
    vi.stubGlobal("navigation", {
      currentEntry: current,
      entries: () => {
        if (condition === "inaccessible entries") throw new Error("inaccessible");
        return [{ index: 0, url: condition === "missing URL" ? undefined : `${window.location.origin}/app/library` }, current];
      },
    });
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await userEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/app/discover");
  });

  it.each([
    ["/app/articles/article-1", "/app/discover?q=private&page=2"],
    ["/app/articles/article-1", "/app/topics/topic-1?source=private"],
    ["/app/topics/topic-1", "/app/library"],
  ])("returns from %s to the verified in-app history entry %s", async (current, previous) => {
    window.history.replaceState(null, "", `${current}?private=current`);
    historyEntries(`${window.location.origin}${previous}`);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await userEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(back).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("keeps Discover available even when in-app history exists", async () => {
    historyEntries(`${window.location.origin}/app/library`);
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await userEvent.click(screen.getByRole("link", { name: "Discover" }));
    expect(back).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/app/discover");
  });
});
