import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PublicHeader } from "./public-header";

afterEach(cleanup);

describe("public header", () => {
  it("routes account calls to the real auth pages", () => {
    render(<PublicHeader />);

    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Registration status" }).getAttribute("href")).toBe("/register");
    expect(screen.queryByRole("link", { name: "Create account" })).toBeNull();
  });

  it("opens the mobile navigation and closes it with Escape, returning focus", async () => {
    const user = userEvent.setup();
    render(<PublicHeader />);
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    await user.click(trigger);

    const mobileNavigation = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(within(mobileNavigation).getByRole("link", { name: "Registration status" }).getAttribute("href")).toBe("/register");
    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(screen.getByRole("button", { name: "Open navigation" }).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });
});
