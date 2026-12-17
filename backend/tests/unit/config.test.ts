import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfig } from "../../src/config.js";

describe("loadConfig", () => {
  it("provides local defaults and parses configured values", () => {
    expect(loadConfig({})).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      HOST: "0.0.0.0",
      LOG_LEVEL: "info",
      SUPABASE_AUTH_TIMEOUT_MS: 5_000,
      SUPABASE_REST_TIMEOUT_MS: 5_000,
      SHUTDOWN_TIMEOUT_MS: 10_000,
      BACKGROUND_JOBS_ENABLED: false,
      POLAR_BILLING_ENABLED: false,
      POLAR_ENVIRONMENT: "sandbox",
      POLAR_REFUNDS_ENABLED: false,
      MONETAG_ENABLED: false,
    });

    expect(loadConfig({
      PORT: "8080",
      NODE_ENV: "production",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      STORAGE_UPLOAD_SIGNING_SECRET: "a-random-test-signing-secret-that-is-long-enough",
    })).toMatchObject({
      PORT: 8080,
      NODE_ENV: "production",
    });
  });

  it("fails startup validation without revealing rejected values", () => {
    expect(() => loadConfig({ PORT: "secret-port" })).toThrow(ConfigurationError);
    expect(() => loadConfig({ PORT: "secret-port" })).toThrow("PORT");
    expect(() => loadConfig({ PORT: "secret-port" })).not.toThrow("secret-port");
  });

  it("rejects unsafe port and shutdown timeout values", () => {
    expect(() => loadConfig({ PORT: "0" })).toThrow("PORT");
    expect(() => loadConfig({ SHUTDOWN_TIMEOUT_MS: "999999" })).toThrow("SHUTDOWN_TIMEOUT_MS");
  });

  it("requires a paired server-side proxy URL and key and accepts only the owner-provided HTTPS origin", () => {
    expect(() => loadConfig({ AI_PROXY_BASE_URL: "https://myaiprovidor.onrender.com/v1" })).toThrow("AI_PROXY_API_KEY");
    expect(() => loadConfig({ AI_PROXY_API_KEY: "super-secret-proxy-key-value" })).toThrow("AI_PROXY_BASE_URL");
    expect(() => loadConfig({ AI_PROXY_BASE_URL: "https://attacker.example/v1", AI_PROXY_API_KEY: "super-secret-proxy-key-value" })).toThrow("AI_PROXY_BASE_URL");
    const invalidOrigin = () => loadConfig({ AI_PROXY_BASE_URL: "http://myaiprovidor.onrender.com/v1", AI_PROXY_API_KEY: "super-secret-proxy-key-value" });
    expect(invalidOrigin).toThrow("AI_PROXY_BASE_URL");
    expect(invalidOrigin).not.toThrow("super-secret-proxy-key-value");
    expect(() => loadConfig({ AI_PROXY_BASE_URL: "https://myaiprovidor.onrender.com/v1", AI_PROXY_API_KEY: "super-secret-proxy-key-value" })).not.toThrow();
  });

  it("accepts the current Supabase publishable-key environment name", () => {
    const config = loadConfig({
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-test-publishable-key",
      SUPABASE_SECRET_KEY: "server-only-test-secret-key",
    });

    expect(config.SUPABASE_ANON_KEY).toBe("public-test-publishable-key");
    expect(config.SUPABASE_SERVICE_ROLE_KEY).toBe("server-only-test-secret-key");
  });

  it("keeps billing and ads disabled by default and validates provider activation requirements", () => {
    expect(() => loadConfig({ POLAR_BILLING_ENABLED: "true" })).toThrow("POLAR_ACCESS_TOKEN");
    expect(() => loadConfig({ MONETAG_ENABLED: "true" })).toThrow("MONETAG_ENABLED");
    expect(() => loadConfig({
      NODE_ENV: "production",
      POLAR_BILLING_ENABLED: "true",
      POLAR_ENVIRONMENT: "sandbox",
      POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
      POLAR_WEBHOOK_SECRET: "whsec_test_secret_long_enough",
      PUBLIC_APP_URL: "https://app.example.test",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
    })).toThrow("POLAR_ENVIRONMENT");
    expect(() => loadConfig({
      NODE_ENV: "production",
      POLAR_BILLING_ENABLED: "true",
      POLAR_ENVIRONMENT: "production",
      POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
      POLAR_WEBHOOK_SECRET: "whsec_test_secret_long_enough",
      PUBLIC_APP_URL: "https://app.example.test",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      STORAGE_UPLOAD_SIGNING_SECRET: "a-random-test-signing-secret-that-is-long-enough",
    })).not.toThrow();
  });

  it("requires a separate administrative key before enabling refund execution", () => {
    expect(() => loadConfig({
      POLAR_BILLING_ENABLED: "true",
      POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
      POLAR_WEBHOOK_SECRET: "whsec_test_secret_long_enough",
      PUBLIC_APP_URL: "https://app.example.test",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      POLAR_REFUNDS_ENABLED: "true",
    })).toThrow("BILLING_ADMIN_API_KEY");
    expect(() => loadConfig({
      POLAR_BILLING_ENABLED: "true",
      POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
      POLAR_WEBHOOK_SECRET: "whsec_test_secret_long_enough",
      PUBLIC_APP_URL: "https://app.example.test",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      POLAR_REFUNDS_ENABLED: "true",
      BILLING_ADMIN_API_KEY: "admin-refund-test-key-with-at-least-32-bytes",
    })).not.toThrow();
  });
});
