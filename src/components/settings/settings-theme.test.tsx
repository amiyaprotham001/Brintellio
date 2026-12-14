import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SettingsWorkspace } from "./settings-workspace";

vi.mock("@/app/(auth)/actions", () => ({ updateAccountProfile: vi.fn(), updateAccountPassword: vi.fn() }));

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn().mockReturnValue({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }) });
});

afterEach(() => {
  cleanup();
  document.documentElement.className = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("applies and restores a browser-local theme through the real provider", async () => {
  const user = userEvent.setup();
  const view = render(<ThemeProvider attribute="class" defaultTheme="system" enableSystem><SettingsWorkspace initialProfile={null} /></ThemeProvider>);
  await user.click(screen.getByRole("button", { name: "Dark" }));
  await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
  expect(window.localStorage.getItem("theme")).toBe("dark");
  expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
  view.unmount();
  render(<ThemeProvider attribute="class" defaultTheme="system" enableSystem><SettingsWorkspace initialProfile={null} /></ThemeProvider>);
  await waitFor(() => expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true"));
});

it("does not claim persistence if browser storage rejects writes", async () => {
  const user = userEvent.setup();
  vi.spyOn(window.localStorage, "setItem").mockImplementation(() => { throw new DOMException("Blocked", "SecurityError"); });
  render(<ThemeProvider attribute="class" defaultTheme="system" enableSystem><SettingsWorkspace initialProfile={null} /></ThemeProvider>);
  await user.click(screen.getByRole("button", { name: "Dark" }));
  await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
  expect(screen.getByText(/Account identity could not be loaded/)).toBeDefined();
  expect(screen.getByText(/Persistence depends on browser storage/)).toBeDefined();
  expect(window.localStorage.getItem("theme")).toBeNull();
});
