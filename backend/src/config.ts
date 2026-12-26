import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.preprocess(
    (value) => (value === undefined ? 3000 : value),
    z.coerce.number().int().min(1).max(65_535),
  ),
  HOST: z.string().trim().min(1).max(255).default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  FRONTEND_ORIGINS: z.preprocess(
    (value) => typeof value === "string" ? value.split(",").map((origin) => origin.trim()).filter(Boolean) : value,
    z.array(z.string().url()).default([]),
  ),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  OPENALEX_API_KEY: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  POLAR_BILLING_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  POLAR_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  POLAR_ACCESS_TOKEN: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  POLAR_WEBHOOK_SECRET: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  POLAR_REFUNDS_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  BILLING_ADMIN_API_KEY: z.string().min(32).max(8_192).regex(/^\S+$/).optional(),
  PUBLIC_APP_URL: z.string().url().optional(),
  MONETAG_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  STORAGE_UPLOAD_SIGNING_SECRET: z.string().min(32).max(512).optional(),
  DOCUMENT_PROCESSING_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  DISCOVER_INGESTION_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  ALERT_MONITORING_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  ALERT_EMAIL_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
  RESEND_API_KEY: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  ALERT_EMAIL_FROM: z.string().email().optional(),
  DOCUMENT_CLAMAV_HOST: z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.-]+$/).optional(),
  DOCUMENT_CLAMAV_PORT: z.preprocess((value) => value === undefined ? 3310 : value, z.coerce.number().int().min(1).max(65_535)),
  DOCUMENT_OCR_URL: z.string().url().optional(),
  DOCUMENT_OCR_API_KEY: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  DOCUMENT_OCR_VERSION: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/).default("document-ocr-v1"),
  AI_PROXY_BASE_URL: z.string().url().default("https://myaiprovidor.onrender.com/v1"),
  AI_PROXY_API_KEY: z.string().min(16).max(8_192).regex(/^\S+$/).optional(),
  AI_MODEL_REGISTRY_JSON: z.string().min(1).max(65_536).optional(),
  AI_PROMPT_VERSION: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9._-]+$/).default("brintellio-v1"),
  AI_GATEWAY_TIMEOUT_MS: z.preprocess(
    (value) => value === undefined ? 30_000 : value,
    z.coerce.number().int().min(1_000).max(120_000),
  ),
  AI_BYOK_KEYRING_JSON: z.string().min(1).max(16_384).optional(),
  SUPABASE_AUTH_TIMEOUT_MS: z.preprocess(
    (value) => (value === undefined ? 5_000 : value),
    z.coerce.number().int().min(1_000).max(15_000),
  ),
  SUPABASE_REST_TIMEOUT_MS: z.preprocess(
    (value) => (value === undefined ? 5_000 : value),
    z.coerce.number().int().min(1_000).max(15_000),
  ),
  SHUTDOWN_TIMEOUT_MS: z.preprocess(
    (value) => (value === undefined ? 10_000 : value),
    z.coerce.number().int().min(1_000).max(30_000),
  ),
  BACKGROUND_JOBS_ENABLED: z.preprocess((value) => value === "true", z.boolean()).default(false),
});

const configSchema = environmentSchema.superRefine((config, context) => {
  if (Boolean(config.SUPABASE_URL) !== Boolean(config.SUPABASE_ANON_KEY)) {
    context.addIssue({ code: "custom", path: [config.SUPABASE_URL ? "SUPABASE_ANON_KEY" : "SUPABASE_URL"], message: "Both Supabase settings must be configured together." });
  }
  if (config.SUPABASE_SERVICE_ROLE_KEY && !config.SUPABASE_URL) {
    context.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "Server-side Supabase access requires the project URL." });
  }
  if (config.STORAGE_UPLOAD_SIGNING_SECRET && (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY || !config.SUPABASE_SERVICE_ROLE_KEY)) {
    context.addIssue({ code: "custom", path: ["STORAGE_UPLOAD_SIGNING_SECRET"], message: "Private storage upload signing requires complete Supabase credentials." });
  }
  if (config.DOCUMENT_PROCESSING_ENABLED && (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY || !config.SUPABASE_SERVICE_ROLE_KEY || !config.STORAGE_UPLOAD_SIGNING_SECRET || !config.DOCUMENT_CLAMAV_HOST)) {
    context.addIssue({ code: "custom", path: ["DOCUMENT_PROCESSING_ENABLED"], message: "Document processing requires private storage credentials and a configured ClamAV scanner." });
  }
  if (config.DISCOVER_INGESTION_ENABLED && (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY)) {
    context.addIssue({ code: "custom", path: ["DISCOVER_INGESTION_ENABLED"], message: "Discover ingestion requires server-side Supabase access." });
  }
  if (config.ALERT_MONITORING_ENABLED && (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY || !config.DISCOVER_INGESTION_ENABLED)) {
    context.addIssue({ code: "custom", path: ["ALERT_MONITORING_ENABLED"], message: "Alert monitoring requires server-side Supabase access and enabled approved-source ingestion." });
  }
  if (config.ALERT_EMAIL_ENABLED && (!config.ALERT_MONITORING_ENABLED || !config.RESEND_API_KEY || !config.ALERT_EMAIL_FROM)) {
    context.addIssue({ code: "custom", path: ["ALERT_EMAIL_ENABLED"], message: "Alert email requires enabled monitoring, a Resend API key, and a verified sender address." });
  }
  if (config.DOCUMENT_PROCESSING_ENABLED && (!config.DOCUMENT_OCR_URL || !config.DOCUMENT_OCR_API_KEY)) {
    context.addIssue({ code: "custom", path: ["DOCUMENT_OCR_URL"], message: "Document processing requires a configured OCR service for scanned PDFs." });
  }
  if (Boolean(config.DOCUMENT_OCR_URL) !== Boolean(config.DOCUMENT_OCR_API_KEY)) {
    context.addIssue({ code: "custom", path: [config.DOCUMENT_OCR_URL ? "DOCUMENT_OCR_API_KEY" : "DOCUMENT_OCR_URL"], message: "Both OCR endpoint settings must be configured together." });
  }
  if (Boolean(config.RESEND_API_KEY) !== Boolean(config.ALERT_EMAIL_FROM)) {
    context.addIssue({ code: "custom", path: [config.RESEND_API_KEY ? "ALERT_EMAIL_FROM" : "RESEND_API_KEY"], message: "Both alert email provider settings must be configured together." });
  }
  if (config.DOCUMENT_OCR_URL) {
    const url = new URL(config.DOCUMENT_OCR_URL);
    const localHttp = config.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.search || url.hash) {
      context.addIssue({ code: "custom", path: ["DOCUMENT_OCR_URL"], message: "OCR endpoint must use HTTPS and cannot include credentials, query, or fragment." });
    }
  }
  if (config.BACKGROUND_JOBS_ENABLED && (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY)) {
    context.addIssue({ code: "custom", path: ["BACKGROUND_JOBS_ENABLED"], message: "Background jobs require server-side Supabase access." });
  }

  if (config.NODE_ENV === "production" && (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY)) {
    context.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "Supabase Auth configuration is required in production." });
  }
  if (config.NODE_ENV === "production" && config.FRONTEND_ORIGINS.length === 0) {
    context.addIssue({ code: "custom", path: ["FRONTEND_ORIGINS"], message: "Explicit frontend origins are required in production." });
  }
  for (const origin of config.FRONTEND_ORIGINS) {
    const url = new URL(origin);
    const localHttp = config.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.origin !== origin || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      context.addIssue({ code: "custom", path: ["FRONTEND_ORIGINS"], message: "Frontend origins must be exact HTTPS origins (HTTP is permitted for local development)." });
    }
  }

  if (config.NODE_ENV === "production" && !config.STORAGE_UPLOAD_SIGNING_SECRET) {
    context.addIssue({ code: "custom", path: ["STORAGE_UPLOAD_SIGNING_SECRET"], message: "Short-lived storage upload grants require a signing secret in production." });
  }
  if (config.NODE_ENV === "production" && !config.SUPABASE_SERVICE_ROLE_KEY) {
    context.addIssue({ code: "custom", path: ["SUPABASE_SERVICE_ROLE_KEY"], message: "Private storage uploads require server-side Supabase credentials in production." });
  }

  if (config.POLAR_BILLING_ENABLED && (!config.POLAR_ACCESS_TOKEN || !config.POLAR_WEBHOOK_SECRET || !config.PUBLIC_APP_URL)) {
    context.addIssue({ code: "custom", path: ["POLAR_ACCESS_TOKEN"], message: "Polar requires an API token, webhook secret, and public app URL when enabled." });
  }
  if (config.POLAR_BILLING_ENABLED && (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY)) {
    context.addIssue({ code: "custom", path: ["SUPABASE_SERVICE_ROLE_KEY"], message: "Polar billing requires server-side access to billing storage." });
  }

  if (config.PUBLIC_APP_URL) {
    const url = new URL(config.PUBLIC_APP_URL);
    const localHttp = config.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) {
      context.addIssue({ code: "custom", path: ["PUBLIC_APP_URL"], message: "Public app URL must use HTTPS outside local development." });
    }
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      context.addIssue({ code: "custom", path: ["PUBLIC_APP_URL"], message: "Public app URL must be an origin without credentials, query, or fragment." });
    }
  }

  if (config.POLAR_BILLING_ENABLED && config.NODE_ENV === "production" && config.POLAR_ENVIRONMENT !== "production") {
    context.addIssue({ code: "custom", path: ["POLAR_ENVIRONMENT"], message: "Production billing must use Polar production environment explicitly." });
  }

  if (config.POLAR_REFUNDS_ENABLED && !config.POLAR_BILLING_ENABLED) {
    context.addIssue({ code: "custom", path: ["POLAR_BILLING_ENABLED"], message: "Refund operations require Polar billing to be enabled." });
  }
  if (config.POLAR_REFUNDS_ENABLED && !config.BILLING_ADMIN_API_KEY) {
    context.addIssue({ code: "custom", path: ["BILLING_ADMIN_API_KEY"], message: "Refund operations require a dedicated admin API key." });
  }

  if (config.SUPABASE_URL) {
    const url = new URL(config.SUPABASE_URL);
    const localHttp = config.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" && !localHttp) {
      context.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "Supabase URL must use HTTPS outside local development." });
    }
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      context.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "Supabase URL must be a clean project origin." });
    }
  }

  // The approved endpoint is safe to default; AI remains disabled until its key and model registry exist.
  if (config.AI_MODEL_REGISTRY_JSON && !config.AI_PROXY_BASE_URL) {
    context.addIssue({ code: "custom", path: ["AI_MODEL_REGISTRY_JSON"], message: "A verified model registry requires the approved private AI proxy." });
  }

  if (config.AI_PROXY_BASE_URL) {
    const url = new URL(config.AI_PROXY_BASE_URL);
    if (url.protocol !== "https:" || url.hostname !== "myaiprovidor.onrender.com"
      || url.username || url.password || url.pathname !== "/v1" || url.search || url.hash) {
      context.addIssue({ code: "custom", path: ["AI_PROXY_BASE_URL"], message: "Private AI proxy URL must be the approved HTTPS /v1 origin." });
    }
  }

  if (config.MONETAG_ENABLED && (config.NODE_ENV !== "production" || !config.POLAR_BILLING_ENABLED || !config.PUBLIC_APP_URL)) {
    context.addIssue({ code: "custom", path: ["MONETAG_ENABLED"], message: "Monetag requires production mode, billing identity, and an approved public app origin." });
  }
});

export type AppConfig = z.infer<typeof configSchema>;

export class ConfigurationError extends Error {
  constructor(keys: string[]) {
    super(`Invalid backend environment configuration: ${keys.join(", ")}`);
    this.name = "ConfigurationError";
  }
}

export function loadConfig(environment: NodeJS.ProcessEnv): AppConfig {
  const result = configSchema.safeParse({
    ...environment,
    SUPABASE_ANON_KEY: environment.SUPABASE_PUBLISHABLE_KEY ?? environment.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: environment.SUPABASE_SECRET_KEY ?? environment.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!result.success) {
    throw new ConfigurationError([...new Set(result.error.issues.map((issue) => String(issue.path[0])))]);
  }

  return result.data;
}
