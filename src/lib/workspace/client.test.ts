import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("workspace API transport selection", () => {
  it("keeps the current same-origin API as the safe default", async () => {
    vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "legacy");
    const { workspaceApiPrefix } = await import("./client");
    expect(workspaceApiPrefix).toBe("/api/v1");
  });

  it("uses the session BFF only when explicitly enabled", async () => {
    vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "bff");
    const { workspaceApiPrefix } = await import("./client");
    expect(workspaceApiPrefix).toBe("/api/backend/v1");
  });
});
