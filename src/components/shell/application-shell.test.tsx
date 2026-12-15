import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { applicationNavigationGroups } from "./application-navigation";
import { ApplicationShell, useShellAccountProfile, useUpdateShellAccountName } from "./application-shell";

const mocks = vi.hoisted(() => ({ signOut: vi.fn(), notifyError: vi.fn(), rethrow: vi.fn(), setTheme: vi.fn(), pathname: "/app", search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, useSearchParams: () => new URLSearchParams(mocks.search), unstable_rethrow: mocks.rethrow }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: mocks.setTheme }) }));
vi.mock("@/app/(auth)/actions", () => ({ signOut: mocks.signOut }));
vi.mock("@/components/ui/notifications", () => ({ notifyError: mocks.notifyError }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.signOut.mockResolvedValue({});
  mocks.pathname = "/app";
  mocks.search = "";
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

  it("provides five linked groups with independently operable disclosures", async () => {
    const user = userEvent.setup();
    renderShell();

    expect(applicationNavigationGroups.map(({ label }) => label)).toEqual(["Home", "Discover", "Research", "Library", "Workspace"]);
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#main-content");
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(navigation).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    expect(within(navigation).getAllByRole("link")).toHaveLength(5);
    for (const group of applicationNavigationGroups.filter((item) => item.children.length)) {
      expect(within(navigation).getByRole("link", { name: group.label }).getAttribute("href")).toBe(group.href);
      const disclosure = within(navigation).getByRole("button", { name: `Expand ${group.label} navigation` });
      await user.click(disclosure);
      expect(disclosure.getAttribute("aria-expanded")).toBe("true");
      for (const child of group.children) expect(within(navigation).getByRole("link", { name: child.label }).getAttribute("href")).toBe(child.href);
    }
    expect(within(navigation).queryByRole("link", { name: "Developer" })).toBeNull();
    expect(within(navigation).queryByRole("link", { name: "Settings" })).toBeNull();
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
    expect(within(mobileNavigation).getByRole("link", { name: "Home" }).className).toContain("h-control-lg");
    expect(within(mobileNavigation).getByRole("link", { name: "Discover" }).getAttribute("href")).toBe("/app/discover");
    await user.click(within(mobileNavigation).getByRole("button", { name: "Expand Discover navigation" }));
    expect(within(mobileNavigation).getByRole("link", { name: "Digest" }).getAttribute("href")).toBe("/app/digest");
    await user.click(within(mobileNavigation).getByRole("button", { name: "Expand Research navigation" }));
    expect(within(mobileNavigation).getByRole("link", { name: "Verify" }).getAttribute("href")).toBe("/app/verify");
    expect(within(mobileNavigation).getByRole("link", { name: "Translate" }).getAttribute("href")).toBe("/app/translate");
    expect(within(mobileNavigation).getByRole("link", { name: "Workspace" }).getAttribute("href")).toBe("/app/workspace");
    await user.click(within(mobileNavigation).getByRole("button", { name: "Expand Workspace navigation" }));
    expect(within(mobileNavigation).getByRole("link", { name: "Alerts" }).getAttribute("href")).toBe("/app/alerts");
    await user.click(within(mobileNavigation).getByRole("button", { name: "Expand Library navigation" }));
    expect(within(mobileNavigation).getByRole("link", { name: "Documents" }).getAttribute("href")).toBe("/app/documents");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open navigation" })));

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
    expect(within(navigation).getByRole("button", { name: "Collapse Library navigation" }).getAttribute("aria-expanded")).toBe("true");
    expect(within(navigation).getByRole("link", { name: "Documents" }).getAttribute("aria-current")).toBe("location");
    const breadcrumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumbs).getByRole("link", { name: "Documents" }).getAttribute("href")).toBe("/app/documents");
    expect(within(breadcrumbs).getByText("Document details").getAttribute("aria-current")).toBe("page");
    expect(within(breadcrumbs).queryByText("2af57153f89e4de8a98c12ad")).toBeNull();
  });

  it("exposes the parent location in a collapsed rail for an active child", async () => {
    const user = userEvent.setup();
    mocks.pathname = "/app/documents/example";
    renderShell();
    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(navigation).getByRole("link", { name: "Library" }).getAttribute("aria-current")).toBe("location");
    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(within(navigation).getByRole("link", { name: "Documents" }).getAttribute("aria-current")).toBe("location");
  });

  it("keeps the active parent location when its child disclosure is closed", async () => {
    const user = userEvent.setup();
    mocks.pathname = "/app/documents/example";
    renderShell();
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    await user.click(within(navigation).getByRole("button", { name: "Collapse Library navigation" }));
    expect(within(navigation).getByRole("link", { name: "Library" }).getAttribute("aria-current")).toBe("location");
    expect(within(navigation).queryByRole("link", { name: "Documents" })).toBeNull();
    await user.click(within(navigation).getByRole("button", { name: "Expand Library navigation" }));
    expect(within(navigation).getByRole("link", { name: "Documents" }).getAttribute("aria-current")).toBe("location");
    expect(within(navigation).getByRole("link", { name: "Library" }).hasAttribute("aria-current")).toBe(false);
  });

  it("closes the mobile drawer when only the query changes", async () => {
    const user = userEvent.setup();
    mocks.search = "page=1";
    const { rerender } = renderShell();
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("dialog", { name: "Main navigation" })).toBeDefined();
    mocks.search = "page=2";
    rerender(<ApplicationShell userEmail="person@example.test"><p>Workspace content</p></ApplicationShell>);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Main navigation" })).toBeNull());
  });

  it.each([
    ["/app/articles/article-1", "Discover", "Article"],
    ["/app/topics/topic-1", "Discover", "Topic"],
    ["/app/library/collections/collection-1", "Library", "Collection details"],
    ["/app/workspace/projects/project-1", "Workspace", "Project details"],
  ])("maps contextual route %s to its parent without exposing the ID", (path, parent, detail) => {
    mocks.pathname = path;
    renderShell();
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(navigation).getByRole("link", { name: parent }).getAttribute("aria-current")).toBe("location");
    expect(within(navigation).getByRole("button", { name: `Collapse ${parent} navigation` }).getAttribute("aria-expanded")).toBe("true");
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText(detail).getAttribute("aria-current")).toBe("page");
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
    expect(screen.getByRole("menuitem", { name: /Developer and API/ }).getAttribute("href")).toBe("/app/developer");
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
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Sign-out service unavailable.");
  });

  it("keeps unexpected sign-out errors visible outside the account menu", async () => {
    const user = userEvent.setup();
    mocks.signOut.mockRejectedValue(new Error("network detail"));
    renderShell();
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Sign out could not be completed");
    expect(screen.getByRole("alert").textContent).not.toContain("network detail");
  });

  it("prevents concurrent sign-outs and shows a deferred failure after dismissal", async () => {
    const user = userEvent.setup();
    let resolveSignOut!: (result: { error: string }) => void;
    mocks.signOut.mockReturnValueOnce(new Promise((resolve) => { resolveSignOut = resolve; }));
    const { rerender } = renderShell();

    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(screen.getByRole("menuitem", { name: "Signing out..." }).getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByRole("menuitem", { name: "Signing out..." }).getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{Enter}");
    expect(mocks.signOut).toHaveBeenCalledOnce();
    await user.keyboard("{Escape}");

    await act(async () => { resolveSignOut({ error: "Sign-out service unavailable." }); });
    expect(screen.getByRole("alert").textContent).toContain("Sign-out service unavailable.");
    expect(mocks.notifyError).toHaveBeenCalledWith("Sign-out service unavailable.");

    mocks.pathname = "/app/research";
    rerender(<ApplicationShell userEmail="person@example.test"><p>Workspace content</p></ApplicationShell>);
    expect(screen.getByRole("alert").textContent).toContain("Sign-out service unavailable.");
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(mocks.signOut).toHaveBeenCalledTimes(2);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
