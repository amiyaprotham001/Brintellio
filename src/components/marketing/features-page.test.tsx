import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturesPage } from "./features-page";

afterEach(cleanup);

describe("features page", () => {
  it("presents the documented modules as a connected product blueprint", () => {
    render(<FeaturesPage />);

    for (const name of [
      "Discover",
      "Digest",
      "Research",
      "Documents",
      "Listen",
      "Verify",
      "Library",
      "AI Assistant",
      "Alerts",
      "Translate",
      "Workspace",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name })).toBeDefined();
    }

    expect(screen.getByText(/Availability depends on configured services/)).toBeDefined();
    expect(screen.getByText(/No feature is currently assigned to a paid or free tier/)).toBeDefined();
    expect(screen.getByRole("link", { name: /View pricing status/ }).getAttribute("href")).toBe("/pricing");
    expect(screen.getByRole("link", { name: /Sign in to workspace/ }).getAttribute("href")).toBe("/login?next=%2Fapp");
  });
});
