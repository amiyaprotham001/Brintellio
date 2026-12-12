import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PageHeader } from "./page-header";

afterEach(cleanup);

it("renders the page heading and description", () => {
  render(<PageHeader title="Overview" description="Your workspace" />);

  expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeDefined();
  expect(screen.getByRole("heading", { level: 1 }).className).toContain("type-title");
  expect(screen.getByText("Your workspace")).toBeDefined();
});

it("keeps long titles flexible and lets action groups wrap responsively", () => {
  render(<PageHeader title="A long page title that needs room" actions={<button type="button">Refresh page</button>} />);

  expect(screen.getByRole("heading", { level: 1 }).parentElement?.className).toContain("flex-1");
  expect(screen.getByRole("button", { name: "Refresh page" }).parentElement?.className).toContain("sm:max-w-[45%]");
});
