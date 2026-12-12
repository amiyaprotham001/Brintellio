import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RelatedStoryGroup, sourceDirectoryHref, StoryDates } from "./story-provenance";

afterEach(() => cleanup());

describe("story provenance", () => {
  it("separates publication and retrieval timestamps and preserves supplied precision", () => {
    const { container } = render(<StoryDates publishedAt="2026-12-10T09:00:00.000Z" retrievedAt="2026-12-11T07:00:00.000Z" />);

    expect(screen.getByText("Dec 10, 2026, 9:00 AM UTC").tagName).toBe("TIME");
    expect(screen.getByText("Dec 11, 2026, 7:00 AM UTC").tagName).toBe("TIME");
    expect(Array.from(container.querySelectorAll("dt")).map((element) => element.textContent?.trim())).toEqual(["Published", "Retrieval date"]);
  });

  it("does not invent a time for date-only metadata", () => {
    const { container } = render(<StoryDates publishedAt="2026-12-10" />);

    expect(screen.getByText("Dec 10, 2026")).toBeDefined();
    expect(screen.queryByText(/12:00/)).toBeNull();
    expect(container.querySelector("dt")?.textContent?.trim()).toBe("Published");
    expect(Array.from(container.querySelectorAll("dd")).map((element) => element.textContent)).toEqual(["Dec 10, 2026", "not provided"]);
  });

  it("targets source records by their actual catalog name and ID", () => {
    expect(sourceDirectoryHref("Example Publisher", "source-1")).toBe("/app/sources?q=Example%20Publisher#source-source-1");
  });

  it("labels related records as a grouping, not independent confirmation", () => {
    render(<RelatedStoryGroup stories={[{ id: "story-2", title: "Another account", sourceId: "source-2", sourceName: "Example Publisher", sourceUrl: null, articleUrl: null, publishedAt: "2026-12-10T09:00:00.000Z", retrievedAt: "2026-12-11T07:00:00.000Z", freshnessLabel: "Recently found" }]} />);

    expect(screen.getByText(/Other stories grouped by Discover/)).toBeDefined();
    expect(screen.getByText(/does not establish independent confirmation of the same claim/i)).toBeDefined();
    expect(screen.getByRole("link", { name: "Example Publisher" }).getAttribute("href")).toContain("#source-source-2");
    expect(screen.getByText("Dec 10, 2026, 9:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Dec 11, 2026, 7:00 AM UTC")).toBeDefined();
    expect(screen.getByText("Freshness: Recently found")).toBeDefined();
  });
});
