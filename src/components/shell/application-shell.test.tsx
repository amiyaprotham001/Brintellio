import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { applicationNavigationGroups } from "./application-navigation";
import { ApplicationShell, useShellAccountProfile, useUpdateShellAccountName } from "./application-shell";

const mocks = vi.hoisted(() => ({ signOut: vi.fn(), notifyError: vi.fn(), setTheme: vi.fn(), pathname: "/app" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: mocks.setTheme }) }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: mocks.signOut }));
vi.mock("@/components/ui/notifications", () => ({ notifyError: mocks.notifyError }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.signOut.mockResolvedValue({});
  mocks.pathname = "/app";
});

function renderShell() {
  return render(
    <ApplicationShell userEmail="person@example.test"><p>Workspace content</p></ApplicationShell>,
    { wrapper: ({ children }) => <TooltipProvider>{children}</TooltipProvider> },
  );
}

function AccountProfileProbe() {
  const profile = useShellAccountProfile();
  const updateName = useUpdateShellAccountName();
  return <><p>{profile?.fullName ?? "No account profile"}</p><button type="button" onClick={() => updateName("Updated name")}>Update account name</button></>;
}

describe("authenticated application shell", () => {
  it("shares the authenticated profile and reflects successful name updates", async () => {
    const user = userEvent.setup();
    render(
      <ApplicationShell accountProfile={{ email: "person@example.test", emailVerified: true, fullName: "Avery Example" }}>
        <AccountProfileProbe />
      </ApplicationShell>,
      { wrapper: ({ children }) => <TooltipProvider>{children}</TooltipProvider> },
    );

    expect(screen.getByText("Avery Example")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Update account name" }));
    expect(screen.getByText("Updated name")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    const accountMenu = screen.getByRole("menu");
    expect(within(accountMenu).getByText("Updated name")).toBeDefined();
    expect(within(accountMenu).getByText("person@example.test")).toBeDefined();
  });

  it("provides grouped navigation with only the implemented route active", () => {
    renderShell();

    expect(applicationNavigationGroups.map(({ label }) => label)).toEqual(["Your space", "Intelligence", "Knowledge", "Workspace"]);
    expect(applicationNavigationGroups.flatMap(({ items }) => items.map(({ label }) => label))).toEqual([
      "Overview",
      "Discover",
      "Digest",
      "Research",
      "Verify",
      "AI Assistant",
      "Translate",
      "Sources",
      "Documents",
      "Listen",
      "Library",
      "Notes & Highlights",
      "Alerts",
      "Workspace",
      "Developer",
      "Settings",
    ]);
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#main-content");
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const overview = within(navigation).getByRole("link", { name: "Overview" });
    expect(overview.getAttribute("href")).toBe("/app");
    expect(overview.getAttribute("aria-current")).toBe("page");
    const discover = within(navigation).getByRole("link", { name: "Discover" });
    expect(discover.getAttribute("href")).toBe("/app/discover");
    expect(within(navigation).getByRole("link", { name: "Digest" }).getAttribute("href")).toBe("/app/digest");
    expect(within(navigation).getByRole("link", { name: "Research" }).getAttribute("href")).toBe("/app/research");
    expect(within(navigation).getByRole("link", { name: "Research" }).getAttribute("href")).toBe("/app/research");
    expect(within(navigation).getByRole("link", { name: "Verify" }).getAttribute("href")).toBe("/app/verify");
    expect(within(navigation).getByRole("link", { name: "Sources" }).getAttribute("href")).toBe("/app/sources");
    expect(within(navigation).getByRole("link", { name: "Documents" }).getAttribute("href")).toBe("/app/documents");
    expect(within(navigation).getByRole("link", { name: "Listen" }).getAttribute("href")).toBe("/app/listen");
    expect(within(navigation).getByRole("link", { name: "Library" }).getAttribute("href")).toBe("/app/library");
    expect(within(navigation).getByRole("link", { name: "Notes & Highlights" }).getAttribute("href")).toBe("/app/notes");
    expect(within(navigation).getByRole("link", { name: "AI Assistant" }).getAttribute("href")).toBe("/app/assistant");
    expect(within(navigation).getByRole("link", { name: "Translate" }).getAttribute("href")).toBe("/app/translate");
    expect(within(navigation).getByRole("link", { name: "Alerts" }).getAttribute("href")).toBe("/app/alerts");
    expect(within(navigation).getByRole("link", { name: "Workspace" }).getAttribute("href")).toBe("/app/workspace");
    expect(within(navigation).getByRole("link", { name: "Developer" }).getAttribute("href")).toBe("/app/developer");
    expect(within(navigation).getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/app/settings");

    const plannedItems = applicationNavigationGroups.flatMap(({ items }) => items.filter((item) => item.availability === "planned"));
    for (const item of plannedItems) {
      const control = within(navigation).getByRole("button", { name: `${item.label}, planned` });
      expect((control as HTMLButtonElement).disabled).toBe(true);
      expect(control.hasAttribute("href")).toBe(false);
      expect(within(navigation).queryByRole("link", { name: item.label })).toBeNull();
    }
    expect(within(navigation).getAllByRole("link")).toHaveLength(16);
    expect(screen.getByRole("banner")).toBeDefined();
    expect(screen.getByRole("main").id).toBe("main-content");
    expect(screen.getByText("Workspace content")).toBeDefined();
    expect(within(navigation).getByRole("link", { name: "Research" }).className).toContain("h-control-lg");
  });

  it("opens mobile navigation and shows the authenticated account context", async () => {
    const user = userEvent.setup();
    renderShell();

    const collapseButton = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(collapseButton.className).toContain("h-control-lg");
    await user.click(collapseButton);
    expect(screen.getByRole("button", { name: "Expand sidebar" }).getAttribute("aria-expanded")).toBe("false");

    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    const mobileNavigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(mobileNavigation).getByRole("link", { name: "Overview" }).className).toContain("h-control-lg");
    expect(within(mobileNavigation).getByRole("link", { name: "Discover" }).getAttribute("href")).toBe("/app/discover");
    expect(within(mobileNavigation).getByRole("link", { name: "Digest" }).getAttribute("href")).toBe("/app/digest");
    expect(within(mobileNavigation).getByRole("link", { name: "Research" }).getAttribute("href")).toBe("/app/research");
    expect(within(mobileNavigation).getByRole("link", { name: "Research" }).getAttribute("href")).toBe("/app/research");
    expect(within(mobileNavigation).getByRole("link", { name: "Verify" }).getAttribute("href")).toBe("/app/verify");
    expect(within(mobileNavigation).getByRole("link", { name: "Translate" }).getAttribute("href")).toBe("/app/translate");
    expect(within(mobileNavigation).getByRole("link", { name: "Workspace" }).getAttribute("href")).toBe("/app/workspace");
    expect(within(mobileNavigation).getByRole("link", { name: "Developer" }).getAttribute("href")).toBe("/app/developer");
    expect(within(mobileNavigation).getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/app/settings");
    expect(within(mobileNavigation).getByRole("link", { name: "Alerts" }).getAttribute("href")).toBe("/app/alerts");
    expect(within(mobileNavigation).getByRole("link", { name: "Documents" }).getAttribute("href")).toBe("/app/documents");
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByText("person@example.test")).toBeDefined();
  });

  it("provides search, breadcrumb, notifications, and account controls in the shared header", () => {
    renderShell();

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("navigation", { name: "Breadcrumb" })).toBeDefined();
    expect(within(header).getByRole("button", { name: /^Search workspace/ })).toBeDefined();
    expect(within(header).getByRole("button", { name: /^Search workspace/ }).getAttribute("aria-keyshortcuts")).toBe("Control+K Meta+K");
    expect(within(header).getByRole("button", { name: "Notifications" })).toBeDefined();
    expect(within(header).getByRole("button", { name: "Account menu" })).toBeDefined();
    expect(within(header).getByRole("button", { name: "Choose theme" })).toBeDefined();
    expect(within(header).getByRole("button", { name: /^Search workspace/ }).className).toContain("!h-[44px]");
    expect(header.className).toContain("h-[var(--header-height)]");
    expect(header.className).toContain("sm:px-6");
    expect(screen.getByRole("main").className).toContain("overflow-x-hidden");
  });

  it("keeps the matching section active and uses readable nested breadcrumbs", () => {
    mocks.pathname = "/app/documents/2af57153f89e4de8a98c12ad";
    renderShell();

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(navigation).getByRole("link", { name: "Documents" }).getAttribute("aria-current")).toBe("page");
    const breadcrumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumbs).getByRole("link", { name: "Documents" }).getAttribute("href")).toBe("/app/documents");
    expect(within(breadcrumbs).getByText("Document details").getAttribute("aria-current")).toBe("page");
    expect(within(breadcrumbs).queryByText("2af57153f89e4de8a98c12ad")).toBeNull();
  });

  it("keeps notification and account utilities honest and session-aware", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByRole("status").textContent).toContain("No notifications have been loaded");
    expect(screen.queryByRole("list", { name: "Notifications" })).toBeNull();

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByText("person@example.test")).toBeDefined();
    expect(screen.getByRole("menuitem", { name: "Profile and settings" }).getAttribute("href")).toBe("/app/settings");
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("uses next-themes for local appearance choices and contextualizes persistence", async () => {
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByRole("button", { name: "Choose theme" }));
    expect(screen.getByText("Saved in this browser, not synced to your account.")).toBeDefined();
    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(mocks.setTheme).toHaveBeenCalledWith("dark");
  });

  it("reports sign-out failures through the shared toast utility", async () => {
    const user = userEvent.setup();
    mocks.signOut.mockResolvedValue({ error: "Sign-out service unavailable." });
    renderShell();

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(mocks.notifyError).toHaveBeenCalledWith("Sign-out service unavailable.");
  });
});
