import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PublicHomePage from "./page";

afterEach(cleanup);

describe("public landing page", () => {
  it("describes Brintellio and routes account CTAs through authentication", () => {
    render(<PublicHomePage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Understanding takes work.");
    expect(screen.getByText(/AI-powered Information, Research & Knowledge Intelligence Platform/)).toBeDefined();
    expect(screen.getByRole("link", { name: /Sign in to your workspace/ }).getAttribute("href")).toBe("/login?next=%2Fapp");
    expect(screen.getAllByRole("link", { name: "Create account" })[0]?.getAttribute("href")).toBe("/register?next=%2Fapp");
    expect(screen.getByRole("link", { name: /See the approach/ }).getAttribute("href")).toBe("#workflow");
    expect(screen.getByRole("link", { name: /Sign in to the workspace/ }).getAttribute("href")).toBe("/login?next=%2Fapp");
  });

  it("presents the requested workflow and labels the interface as a static concept", () => {
    render(<PublicHomePage />);

    const workflowSection = screen.getByRole("region", { name: "Discover to understand, not just to scroll." });
    expect(within(workflowSection).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "Discover",
      "Understand",
      "Verify",
      "Listen",
      "Remember",
    ]);
    expect(screen.getByText("Static concept")).toBeDefined();
    expect(screen.getByText(/AI tools and source checks are not live/)).toBeDefined();
  });

  it("states the current preview's data and capability limits", () => {
    render(<PublicHomePage />);

    expect(screen.getByRole("heading", { name: "No promises about controls that are not here yet." })).toBeDefined();
    expect(screen.getByText(/Account sign-in, registration, email verification, and password recovery use Supabase Auth/)).toBeDefined();
    expect(screen.getByText(/Please do not treat the illustrative preview as a secure place to store sensitive information/)).toBeDefined();
  });
});
