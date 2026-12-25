import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthCallbackUrl } from "./server";

const originalBaseUrl = process.env.APP_BASE_URL;
const originalProductionBaseUrl = process.env.APP_BASE_URL_PRODUCTION;
const originalPreviewBaseUrl = process.env.APP_BASE_URL_PREVIEW;
const originalDeploymentEnvironment = process.env.BRINTELLIO_DEPLOYMENT_ENV;

afterEach(() => {
  if (originalBaseUrl === undefined) delete process.env.APP_BASE_URL;
  else process.env.APP_BASE_URL = originalBaseUrl;
  if (originalProductionBaseUrl === undefined) delete process.env.APP_BASE_URL_PRODUCTION;
  else process.env.APP_BASE_URL_PRODUCTION = originalProductionBaseUrl;
  if (originalPreviewBaseUrl === undefined) delete process.env.APP_BASE_URL_PREVIEW;
  else process.env.APP_BASE_URL_PREVIEW = originalPreviewBaseUrl;
  if (originalDeploymentEnvironment === undefined) delete process.env.BRINTELLIO_DEPLOYMENT_ENV;
  else process.env.BRINTELLIO_DEPLOYMENT_ENV = originalDeploymentEnvironment;
  vi.unstubAllEnvs();
});

describe("server-side auth callback URLs", () => {
  it("allows HTTPS deployment origins and local HTTP only outside production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "production");
    process.env.APP_BASE_URL_PRODUCTION = "https://brintellio.example";
    expect(getAuthCallbackUrl("/app")).toBe("https://brintellio.example/auth/callback?next=%2Fapp");
    process.env.APP_BASE_URL_PRODUCTION = "http://localhost:3000";
    expect(getAuthCallbackUrl("/app")).toBeNull();

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "development");
    process.env.APP_BASE_URL = "http://localhost:3000";
    expect(getAuthCallbackUrl("/app")).toBe("http://localhost:3000/auth/callback?next=%2Fapp");
  });

  it("selects a separate preview callback origin and rejects missing deployment configuration", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "preview");
    process.env.APP_BASE_URL_PRODUCTION = "https://brintellio.me";
    process.env.APP_BASE_URL_PREVIEW = "https://preview.brintellio.example";
    expect(getAuthCallbackUrl("/app")).toBe("https://preview.brintellio.example/auth/callback?next=%2Fapp");
    expect(getAuthCallbackUrl("/app")).not.toContain("brintellio.me/auth");

    delete process.env.APP_BASE_URL_PREVIEW;
    expect(getAuthCallbackUrl("/app")).toBeNull();
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "");
    expect(getAuthCallbackUrl("/app")).toBeNull();
  });

  it("rejects non-web protocols and credential-bearing callback origins", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "development");
    process.env.APP_BASE_URL = "ftp://localhost";
    expect(getAuthCallbackUrl("/app")).toBeNull();
    process.env.APP_BASE_URL = "https://user:password@brintellio.example";
    expect(getAuthCallbackUrl("/app")).toBeNull();
  });
});
