import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DeveloperDocs, DeveloperOverview, DeveloperPlannedPage } from "./developer-portal";

afterEach(cleanup);

describe("Developer portal foundation", () => {
  it("provides useful portal navigation while describing only real availability", () => {
    render(<DeveloperOverview />);

    expect(screen.getByRole("heading", { name: "Developer portal" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Developer API status" }).textContent).toContain("Public API not available");
    const navigation = screen.getByRole("navigation", { name: "Developer portal" });
    expect(within(navigation).getByRole("link", { name: "API documentation" }).getAttribute("href")).toBe("/app/developer/docs");
    for (const [label, href] of [[/API keys Planned/, "/app/developer/api-keys"], [/Usage Planned/, "/app/developer/usage"], [/Webhooks Planned/, "/app/developer/webhooks"]] as const) {
      const link = within(navigation).getByRole("link", { name: label });
      expect(link.getAttribute("href")).toBe(href);
      expect(link.getAttribute("aria-current")).toBeNull();
    }
  });

  it("offers navigable documentation sections without publishing internal APIs", () => {
    render(<DeveloperDocs />);

    const navigation = screen.getByRole("navigation", { name: "Documentation sections" });
    for (const [label, href] of [["Getting started", "#getting-started"], ["Authentication", "#authentication"], ["API reference", "#api-reference"], ["Errors and limits", "#errors-and-limits"]]) {
      expect(within(navigation).getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    }
    expect(screen.getByText(/internal `\/api\/v1\/\*` product routes/).textContent).toContain("external integration");
    expect(screen.getByText(/No public endpoint reference has been published/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /copy.*api/i })).toBeNull();
  });

  it.each([
    ["api-keys", "API key management", "No key listing or issuance service is connected"],
    ["usage", "Usage dashboard", "not displayed as zero"],
    ["webhooks", "Webhooks", "No endpoints, event subscriptions"],
  ] as const)("marks %s as planned without creating operational data", (section, title, unavailableText) => {
    render(<DeveloperPlannedPage section={section} />);

    expect(screen.getByRole("heading", { name: title })).toBeDefined();
    expect(screen.getByRole("region", { name: `${title} availability` }).textContent).toContain("Planned · unavailable");
    expect(screen.getByRole("region", { name: `${title} availability` }).textContent).toContain(unavailableText);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
