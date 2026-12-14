import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturesPage } from "./features-page";

afterEach(cleanup);

describe("features page", () => {
  it("presents the documented modules as a connected product blueprint", () => {
    render(<FeaturesPage />);

    for (const name of ["Discover and read", "Research and verify", "Work with your material", "Return and continue"]) {
      expect(screen.getByRole("heading", { level: 3, name })).toBeDefined();
    }

    expect(screen.getByText(/A workspace page is not proof that its service is live/)).toBeDefined();
    expect(screen.getAllByText("UI ready · service unverified")).toHaveLength(5);
    expect(screen.getByRole("heading", { name: "Planned" })).toBeDefined();
    expect(screen.getByRole("link", { name: /View pricing status/ }).getAttribute("href")).toBe("/pricing");
    expect(screen.getByRole("link", { name: /Sign in to view Discover/ }).getAttribute("href")).toBe("/login?next=%2Fapp%2Fdiscover");
    expect(screen.getByRole("link", { name: /Sign in to view Research/ }).getAttribute("href")).toBe("/login?next=%2Fapp%2Fresearch");
    expect(screen.getByRole("link", { name: /Sign in to view Documents/ }).getAttribute("href")).toBe("/login?next=%2Fapp%2Fdocuments");
    expect(screen.getByRole("link", { name: /Sign in to view Workspace/ }).getAttribute("href")).toBe("/login?next=%2Fapp%2Fworkspace");
  });
});
