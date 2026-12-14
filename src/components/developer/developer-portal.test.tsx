import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeveloperDocs, DeveloperOverview, DeveloperPlannedPage } from "./developer-portal";

const route = vi.hoisted(() => ({ pathname: "/app/developer" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

afterEach(cleanup);

describe("Developer portal foundation", () => {
  it("provides useful portal navigation while describing only real availability", () => {
    route.pathname = "/app/developer";
    render(<DeveloperOverview />);

    expect(screen.getByRole("heading", { name: "Developer portal" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Developer API status" }).textContent).toContain("Public API not available");
    const navigation = screen.getByRole("navigation", { name: "Developer portal" });
    expect(within(navigation).getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBe("page");
    expect(within(navigation).getByRole("link", { name: "API documentation" }).getAttribute("href")).toBe("/app/developer/docs");
    for (const [label, href] of [[/API keys Planned/, "/app/developer/api-keys"], [/Usage Planned/, "/app/developer/usage"], [/Webhooks Planned/, "/app/developer/webhooks"]] as const) {
      const link = within(navigation).getByRole("link", { name: label });
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("aria-current")).toBeNull();
    }
    expect(screen.getByRole("link", { name: /SDKs/ }).getAttribute("href")).toBe("/app/developer/docs#sdks");
  });

  it("offers navigable documentation sections without publishing internal APIs", () => {
    route.pathname = "/app/developer/docs";
    render(<DeveloperDocs />);

    const navigation = screen.getByRole("navigation", { name: "Documentation sections" });
    for (const [label, href] of [["Getting started", "#getting-started"], ["Authentication", "#authentication"], ["API reference", "#api-reference"], ["Errors and limits", "#errors-and-limits"], ["SDKs", "#sdks"]]) {
      expect(within(navigation).getByRole("link", { name: label }).getAttribute("href")).toBe(href);
      expect(document.querySelector(href)).not.toBeNull();
    }
    expect(screen.getByText(/Do not reuse a browser session token/).textContent).toContain("internal product routes");
    expect(screen.getByText(/No public endpoint reference has been published/)).toBeDefined();
    expect(screen.getByText(/No public Brintellio SDKs or installation instructions/)).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href")).not.toMatch(/^https?:|^\/api\//);
    }
  });

  it.each([
    ["api-keys", "API key management", "No key listing or issuance service is connected"],
    ["usage", "Usage dashboard", "not displayed as zero"],
    ["webhooks", "Webhooks", "No endpoints, event subscriptions"],
  ] as const)("marks %s as planned without creating operational data", (section, title, unavailableText) => {
    route.pathname = `/app/developer/${section}`;
    render(<DeveloperPlannedPage section={section} />);

    expect(screen.getByRole("heading", { name: title })).toBeDefined();
    expect(screen.getByRole("region", { name: `${title} availability` }).textContent).toContain("Planned · unavailable");
    expect(screen.getByRole("region", { name: `${title} availability` }).textContent).toContain(unavailableText);
    expect(screen.queryByRole("button")).toBeNull();
    const portalNav = screen.getByRole("navigation", { name: "Developer portal" });
    const current = within(portalNav).getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0].getAttribute("href")).toBe(`/app/developer/${section}`);
    expect(screen.getByRole("link", { name: "Developer overview" }).getAttribute("href")).toBe("/app/developer");
    expect(screen.getByRole("link", { name: "Read API documentation status" }).getAttribute("href")).toBe("/app/developer/docs");
  });
});
