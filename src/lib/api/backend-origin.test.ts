import { describe, expect, it } from "vitest";
import { getBackendApiOrigin } from "./backend-origin";

describe("getBackendApiOrigin", () => {
  it("selects independent HTTPS origins for production and preview", () => {
    const environment = {
      NODE_ENV: "production",
      BACKEND_API_ORIGIN_PRODUCTION: "https://api.brintellio.example",
      BACKEND_API_ORIGIN_PREVIEW: "https://api-preview.brintellio.example",
    };

    expect(getBackendApiOrigin({ ...environment, BRINTELLIO_DEPLOYMENT_ENV: "production" }))
      .toBe("https://api.brintellio.example");
    expect(getBackendApiOrigin({ ...environment, BRINTELLIO_DEPLOYMENT_ENV: "preview" }))
      .toBe("https://api-preview.brintellio.example");
  });

  it("fails closed when the production deployment selector or its origin is missing", () => {
    expect(getBackendApiOrigin({ NODE_ENV: "production", BACKEND_API_ORIGIN: "https://legacy.example" })).toBeNull();
    expect(getBackendApiOrigin({ NODE_ENV: "production", BRINTELLIO_DEPLOYMENT_ENV: "production" })).toBeNull();
    expect(getBackendApiOrigin({
      NODE_ENV: "production",
      BRINTELLIO_DEPLOYMENT_ENV: "preview",
      BACKEND_API_ORIGIN_PRODUCTION: "https://api.brintellio.example",
    })).toBeNull();
  });

  it("rejects shared, insecure, or non-origin production configuration", () => {
    const sharedOrigin = {
      NODE_ENV: "production",
      BRINTELLIO_DEPLOYMENT_ENV: "production",
      BACKEND_API_ORIGIN_PRODUCTION: "https://api.brintellio.example",
      BACKEND_API_ORIGIN_PREVIEW: "https://api.brintellio.example",
    };
    expect(getBackendApiOrigin(sharedOrigin)).toBeNull();
    expect(getBackendApiOrigin({ ...sharedOrigin, BACKEND_API_ORIGIN_PRODUCTION: "https://api.example/path" })).toBeNull();
    expect(getBackendApiOrigin({ ...sharedOrigin, BACKEND_API_ORIGIN_PRODUCTION: "http://api.brintellio.example" })).toBeNull();
  });

  it("allows only loopback HTTP for local development", () => {
    expect(getBackendApiOrigin({ NODE_ENV: "development", BACKEND_API_ORIGIN: "http://127.0.0.1:3001" }))
      .toBe("http://127.0.0.1:3001");
    expect(getBackendApiOrigin({ NODE_ENV: "development", BACKEND_API_ORIGIN: "http://api.example.test" })).toBeNull();
    expect(getBackendApiOrigin({ NODE_ENV: "development", BACKEND_API_ORIGIN: "https://api.example.test/path" })).toBeNull();
  });
});
