import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthCallbackUrl } from "./server";

const originalBaseUrl = process.env.APP_BASE_URL;

afterEach(() => {
  if (originalBaseUrl === undefined) delete process.env.APP_BASE_URL;
  else process.env.APP_BASE_URL = originalBaseUrl;
  vi.unstubAllEnvs();
});

describe("server-side auth callback URLs", () => {
  it("allows HTTPS deployment origins and local HTTP only outside production", () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.APP_BASE_URL = "https://brintellio.example";
    expect(getAuthCallbackUrl("/app")).toBe("https://brintellio.example/auth/callback?next=%2Fapp");
    process.env.APP_BASE_URL = "http://localhost:3000";
    expect(getAuthCallbackUrl("/app")).toBeNull();

    vi.stubEnv("NODE_ENV", "development");
    expect(getAuthCallbackUrl("/app")).toBe("http://localhost:3000/auth/callback?next=%2Fapp");
  });

  it("rejects non-web protocols and credential-bearing callback origins", () => {
    vi.stubEnv("NODE_ENV", "development");
    process.env.APP_BASE_URL = "ftp://localhost";
    expect(getAuthCallbackUrl("/app")).toBeNull();
    process.env.APP_BASE_URL = "https://user:password@brintellio.example";
    expect(getAuthCallbackUrl("/app")).toBeNull();
  });
});
