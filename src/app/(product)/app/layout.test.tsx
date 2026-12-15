import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ApplicationError from "./error";
import ApplicationLoading from "./loading";
import ProductLayout from "./layout";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  headers: vi.fn(),
  getUser: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("@/components/audio", () => ({
  AudioPlayer: () => null,
  AudioProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/shell/application-shell", () => ({
  ApplicationShell: ({ children, userEmail }: { children: React.ReactNode; userEmail: string | null }) => (
    <div data-testid="application-shell" data-user-email={userEmail}>{children}</div>
  ),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(new Headers());
});

describe("protected application route boundary", () => {
  it("redirects when Supabase is not configured", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);

    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("fails closed for missing users, auth errors, and session lookup failures", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: mocks.getUser } });
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");

    mocks.getUser.mockResolvedValueOnce({ data: { user: { email: "person@example.test" } }, error: new Error("invalid session") });
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");

    mocks.getUser.mockRejectedValueOnce(new Error("session unavailable"));
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");
  });

  it("preserves a safe deep link when the layout session check fails", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);
    mocks.headers.mockResolvedValue(new Headers({ "x-brintellio-return-path": "/app/library?type=document&page=2" }));
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow(`NEXT_REDIRECT:/login?next=${encodeURIComponent("/app/library?type=document&page=2")}`);
    mocks.headers.mockResolvedValue(new Headers({ "x-brintellio-return-path": "//attacker.example" }));
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");
  });

  it.each(["/app/settings?tab=security", "/app/workspace/projects/project%2F1?workspaceId=space%252F1", "/app/research?taskId=task%2F1"])("preserves the middleware destination %s", async (destination) => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);
    mocks.headers.mockResolvedValue(new Headers({ "x-brintellio-return-path": destination }));
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow(`NEXT_REDIRECT:/login?next=${encodeURIComponent(destination)}`);
  });

  it("rejects a malformed middleware destination", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);
    mocks.headers.mockResolvedValue(new Headers({ "x-brintellio-return-path": "/app/documents/%zz?tab=versions" }));
    await expect(ProductLayout({ children: <p>Private content</p> })).rejects.toThrow("NEXT_REDIRECT:/login?next=%2Fapp");
  });

  it("checks the session once and renders the shell with the authenticated account", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: mocks.getUser } });
    mocks.getUser.mockResolvedValue({ data: { user: { email: "person@example.test" } }, error: null });

    render(await ProductLayout({ children: <p>Private content</p> }));

    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("application-shell").getAttribute("data-user-email")).toBe("person@example.test");
    expect(screen.getByText("Private content")).toBeDefined();
  });
});

describe("application route boundaries", () => {
  it("shows a workspace loading status", () => {
    render(<ApplicationLoading />);
    expect(screen.getByRole("status", { name: "Loading workspace" })).toBeDefined();
  });

  it("shows a recoverable workspace error", async () => {
    const reset = vi.fn();
    const user = (await import("@testing-library/user-event")).default.setup();
    render(<ApplicationError error={new Error("failed")} reset={reset} />);

    expect(screen.getByRole("alert").textContent).toContain("The workspace could not be loaded");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
