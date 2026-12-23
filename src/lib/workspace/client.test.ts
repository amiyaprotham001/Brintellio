import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("workspace API transport selection", () => {
  it("uses the session BFF by default", async () => {
    vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "");
    const { workspaceApiPrefix } = await import("./client");
    expect(workspaceApiPrefix()).toBe("/api/backend/v1");
  });

  it("keeps the legacy routes available as an explicit compatibility mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_WORKSPACE_API_MODE", "legacy");
    const { workspaceApiPrefix } = await import("./client");
    expect(workspaceApiPrefix()).toBe("/api/v1");
  });
});
