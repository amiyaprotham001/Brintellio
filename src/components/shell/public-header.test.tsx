import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicHeader } from "./public-header";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

  it("supports keyboard activation and closes when a link is selected", async () => {
    const user = userEvent.setup();
    render(<PublicHeader />);
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    const link = within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", { name: "Features" });
    link.focus();
    await user.keyboard("{Escape}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);

    await user.keyboard("{Enter}");
    link.addEventListener("click", (event) => event.preventDefault());
    link.focus();
    await user.keyboard("{Enter}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(link.closest("nav")?.hasAttribute("hidden")).toBe(true);
  });

  it("removes menu listeners on close and unmount", async () => {
    const user = userEvent.setup();
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const mediaAdd = vi.fn();
    const mediaRemove = vi.fn();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ addEventListener: mediaAdd, removeEventListener: mediaRemove })));
    const { unmount } = render(<PublicHeader />);
    const trigger = screen.getByRole("button", { name: "Open navigation" });

    await user.click(trigger);
    const keydown = add.mock.calls.find(([type]) => type === "keydown")?.[1];
    const focusin = add.mock.calls.find(([type]) => type === "focusin")?.[1];
    const breakpoint = mediaAdd.mock.calls[0]?.[1];
    expect(keydown).toBeDefined();
    expect(focusin).toBeDefined();
    expect(breakpoint).toBeDefined();
    await user.click(trigger);
    expect(remove).toHaveBeenCalledWith("keydown", keydown);
    expect(remove).toHaveBeenCalledWith("focusin", focusin);
    expect(mediaRemove).toHaveBeenCalledWith("change", breakpoint);

    await user.click(trigger);
    const lastKeydown = add.mock.calls.filter(([type]) => type === "keydown").at(-1)?.[1];
    const lastFocusin = add.mock.calls.filter(([type]) => type === "focusin").at(-1)?.[1];
    const lastBreakpoint = mediaAdd.mock.calls.at(-1)?.[1];
    unmount();
    expect(remove).toHaveBeenCalledWith("keydown", lastKeydown);
    expect(remove).toHaveBeenCalledWith("focusin", lastFocusin);
    expect(mediaRemove).toHaveBeenCalledWith("change", lastBreakpoint);
  });
});
