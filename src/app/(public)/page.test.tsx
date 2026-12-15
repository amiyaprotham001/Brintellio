import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PublicHomePage from "./page";

afterEach(cleanup);

describe("public landing page", () => {
  it("positions the product and links to real public and auth routes", () => {
    render(<PublicHomePage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("information to understanding");
    expect(screen.getByText(/AI-powered information, research and knowledge intelligence platform in development/)).toBeDefined();
    expect(screen.getByRole("link", { name: /Explore the platform/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login?next=%2Fapp");
    expect(screen.getByText(/Account access and individual tools depend on their configured services/)).toBeDefined();
  });

  it("presents the requested workflow and labels the interface as a static concept", () => {
    render(<PublicHomePage />);

    const workflowSection = screen.getByRole("region", { name: "Follow the question, not just the answer." });
    expect(within(workflowSection).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "Discover",
      "Understand",
      "Verify",
      "Listen",
      "Remember",
    ]);
    expect(screen.getByText("Static preview")).toBeDefined();
    expect(screen.getByText(/not live workspace data/)).toBeDefined();
  });

  it("states the current preview's data and capability limits", () => {
    render(<PublicHomePage />);

    expect(screen.getByRole("heading", { name: "The source belongs in the story." })).toBeDefined();
    expect(screen.getByText(/an interpretation is not the same as its source/)).toBeDefined();
    expect(screen.getByText(/Saved material appears here when the library service is available/)).toBeDefined();
    expect(screen.queryByText(/This service is not connected yet/)).toBeNull();
  });
});
