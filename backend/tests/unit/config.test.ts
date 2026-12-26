import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfig } from "../../src/config.js";

describe("loadConfig", () => {
  it("provides local defaults and parses configured values", () => {
    expect(loadConfig({})).toEqual({
      NODE_ENV: "development",
      SUPABASE_ANON_KEY: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined,
      DOCUMENT_PROCESSING_ENABLED: false,
      DISCOVER_INGESTION_ENABLED: false,
      DOCUMENT_CLAMAV_PORT: 3310,
      DOCUMENT_OCR_VERSION: "document-ocr-v1",
      ALERT_MONITORING_ENABLED: false,
      ALERT_EMAIL_ENABLED: false,
      PORT: 3000,
      HOST: "0.0.0.0",
      LOG_LEVEL: "info",
      FRONTEND_ORIGINS: [],
      AI_PROXY_BASE_URL: "https://myaiprovidor.onrender.com/v1",
      AI_PROMPT_VERSION: "brintellio-v1",
      AI_GATEWAY_TIMEOUT_MS: 30_000,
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
      FRONTEND_ORIGINS: "https://app.example.test",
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

  it("requires explicit exact HTTPS frontend origins in production", () => {
    expect(() => loadConfig({
      NODE_ENV: "production",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      STORAGE_UPLOAD_SIGNING_SECRET: "a-random-test-signing-secret-that-is-long-enough",
    })).toThrow("FRONTEND_ORIGINS");

    expect(() => loadConfig({ FRONTEND_ORIGINS: "https://app.example.test/path" })).toThrow("FRONTEND_ORIGINS");
    expect(loadConfig({ FRONTEND_ORIGINS: "http://localhost:3000,https://app.example.test" }).FRONTEND_ORIGINS)
      .toEqual(["http://localhost:3000", "https://app.example.test"]);
  });

  it("defaults to the approved server-side proxy and accepts only that HTTPS origin", () => {
    expect(loadConfig({}).AI_PROXY_BASE_URL).toBe("https://myaiprovidor.onrender.com/v1");
    expect(() => loadConfig({ AI_PROXY_BASE_URL: "https://attacker.example/v1", AI_PROXY_API_KEY: "super-secret-proxy-key-value" })).toThrow("AI_PROXY_BASE_URL");
    const invalidOrigin = () => loadConfig({ AI_PROXY_BASE_URL: "http://myaiprovidor.onrender.com/v1", AI_PROXY_API_KEY: "super-secret-proxy-key-value" });
    expect(invalidOrigin).toThrow("AI_PROXY_BASE_URL");
    expect(invalidOrigin).not.toThrow("super-secret-proxy-key-value");
    expect(() => loadConfig({ AI_PROXY_API_KEY: "super-secret-proxy-key-value" })).not.toThrow();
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

  it("requires complete Supabase configuration for private storage and background jobs", () => {
    expect(() => loadConfig({ SUPABASE_SERVICE_ROLE_KEY: "server-only-test-secret-key" })).toThrow("SUPABASE_URL");
    expect(() => loadConfig({ STORAGE_UPLOAD_SIGNING_SECRET: "a-random-test-signing-secret-that-is-long-enough" }))
      .toThrow("STORAGE_UPLOAD_SIGNING_SECRET");
    expect(() => loadConfig({ BACKGROUND_JOBS_ENABLED: "true" })).toThrow("BACKGROUND_JOBS_ENABLED");
  });

  it("requires a malware scanner and paired private OCR settings for document processing", () => {
    expect(() => loadConfig({ DOCUMENT_PROCESSING_ENABLED: "true" })).toThrow("DOCUMENT_PROCESSING_ENABLED");
    expect(() => loadConfig({ DOCUMENT_OCR_URL: "https://ocr.example.test/recognize" })).toThrow("DOCUMENT_OCR_API_KEY");
    expect(() => loadConfig({ DOCUMENT_OCR_API_KEY: "long-enough-test-ocr-key" })).toThrow("DOCUMENT_OCR_URL");
    expect(() => loadConfig({
      DOCUMENT_PROCESSING_ENABLED: "true",
      DOCUMENT_CLAMAV_HOST: "127.0.0.1",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
      STORAGE_UPLOAD_SIGNING_SECRET: "a-random-test-signing-secret-that-is-long-enough",
      DOCUMENT_OCR_URL: "https://ocr.example.test/recognize",
      DOCUMENT_OCR_API_KEY: "long-enough-test-ocr-key",
    })).not.toThrow();
    expect(() => loadConfig({
      DOCUMENT_OCR_URL: "http://ocr.example.test/recognize",
      DOCUMENT_OCR_API_KEY: "long-enough-test-ocr-key",
    })).toThrow("DOCUMENT_OCR_URL");
  });

  it("requires server-side Supabase configuration before enabling Discover ingestion", () => {
    expect(() => loadConfig({ DISCOVER_INGESTION_ENABLED: "true" })).toThrow("DISCOVER_INGESTION_ENABLED");
    expect(() => loadConfig({ DISCOVER_INGESTION_ENABLED: "true", SUPABASE_URL: "https://project-ref.supabase.co", SUPABASE_ANON_KEY: "public-test-key", SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key" }))
      .not.toThrow();
  });

  it("requires approved source polling and a verified email provider before activating alert delivery", () => {
    expect(() => loadConfig({ ALERT_MONITORING_ENABLED: "true" })).toThrow("ALERT_MONITORING_ENABLED");
    const base = {
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_ANON_KEY: "public-test-key",
      SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key",
      DISCOVER_INGESTION_ENABLED: "true",
      ALERT_MONITORING_ENABLED: "true",
    };
    expect(loadConfig(base).ALERT_MONITORING_ENABLED).toBe(true);
    expect(() => loadConfig({ ...base, ALERT_EMAIL_ENABLED: "true" })).toThrow("ALERT_EMAIL_ENABLED");
    expect(loadConfig({ ...base, ALERT_EMAIL_ENABLED: "true", RESEND_API_KEY: "server-only-resend-key-value", ALERT_EMAIL_FROM: "alerts@example.test" }).ALERT_EMAIL_ENABLED).toBe(true);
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
      FRONTEND_ORIGINS: "https://app.example.test",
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
      FRONTEND_ORIGINS: "https://app.example.test",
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
      FRONTEND_ORIGINS: "https://app.example.test",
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
      FRONTEND_ORIGINS: "https://app.example.test",
    })).not.toThrow();
  });
});
