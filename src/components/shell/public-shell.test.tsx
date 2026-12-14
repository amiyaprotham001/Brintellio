import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PublicFooter } from "./public-footer";
import { PublicHeader } from "./public-header";
import { PublicPagePlaceholder } from "./public-page-placeholder";
import { publicFooterGroups, publicNavigation } from "./public-navigation";
import { PublicShell } from "./public-shell";

afterEach(cleanup);

describe("public website shell", () => {
  it("provides desktop navigation, account CTAs, and a home brand link", () => {
    render(<PublicHeader />);

    const mainNavigation = screen.getByRole("navigation", { name: "Main navigation" });
    for (const { href, label } of publicNavigation) {
      expect(within(mainNavigation).getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    }
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Registration status" }).getAttribute("href")).toBe("/register");
    expect(screen.getByRole("link", { name: /^Brintellio/ }).getAttribute("href")).toBe("/");
  });

  it("opens and closes the accessible mobile navigation", async () => {
    const user = userEvent.setup();
    const { container } = render(<PublicHeader />);

    const toggle = screen.getByRole("button", { name: "Open navigation" });
    const mobileNavigation = container.querySelector<HTMLElement>("#mobile-primary-navigation");
    if (!mobileNavigation) throw new Error("Mobile navigation was not rendered.");
    expect(mobileNavigation.hasAttribute("hidden")).toBe(true);

    await user.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(mobileNavigation.hasAttribute("hidden")).toBe(false);
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBe(mobileNavigation);
    for (const { href, label } of publicNavigation) {
      expect(within(mobileNavigation).getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    }
    expect(within(mobileNavigation).getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login");
    expect(within(mobileNavigation).getByRole("link", { name: "Registration status" }).getAttribute("href")).toBe("/register");

    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(mobileNavigation.hasAttribute("hidden")).toBe(true);
  });

  it("includes footer navigation groups with valid public and workspace destinations", () => {
    render(<PublicFooter />);

    for (const group of publicFooterGroups) {
      const navigation = screen.getByRole("navigation", { name: group.label });
      for (const link of group.links) {
        expect(within(navigation).getByRole("link", { name: new RegExp(link.label) }).getAttribute("href")).toBe(link.href);
      }
    }
    expect(screen.getByRole("link", { name: /^Brintellio/ }).getAttribute("href")).toBe("/");
  });

  it("wraps route content with a skip link, main landmark, and shared footer", () => {
    render(<PublicShell><PublicPagePlaceholder title="Features" /></PublicShell>);

    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#main-content");
    expect(screen.getByRole("main").id).toBe("main-content");
    expect(screen.getByRole("heading", { level: 1, name: "Features" })).toBeDefined();
    expect(screen.getByRole("contentinfo")).toBeDefined();
  });
});
