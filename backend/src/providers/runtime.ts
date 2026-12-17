import { z } from "zod";
import { canonicalContentSchema, finalizeCanonicalRecord, type CanonicalContentRecord } from "./canonical.js";
import { createLogger } from "../logger.js";
import { ProviderError } from "./provider-errors.js";
import type {
  NormalizationContext,
  ProviderContext,
  ProviderHealth,
  ProviderPage,
  ProviderRegistration,
  ProviderUsage,
} from "./provider-types.js";
import { ProviderHttpClient, type ProviderHttpClientOptions } from "./transport.js";

export type ProviderTransportOverrides = Partial<Omit<ProviderHttpClientOptions,
  "providerId" | "timeoutMs" | "minimumIntervalMs" | "cacheTtlMs"
>> & Pick<ProviderHttpClientOptions, "allowedHosts">;

const providerPageSchema = z.object({
  records: z.array(z.unknown()),
  nextCursor: z.string().max(4_096).nullable(),
}).strict();
const healthSchema = z.object({ healthy: z.boolean() }).strict();
const usageSchema = z.object({
  requestsRemaining: z.number().nonnegative().nullable(),
  resetsAt: z.string().datetime({ offset: true }).nullable(),
  quotaName: z.string().max(200).nullable(),
}).strict();

export class ProviderAdapterRuntime<Query, RawRecord> {
  constructor(
    private readonly registration: ProviderRegistration<Query, RawRecord>,
    private readonly transport: ProviderHttpClient,
    private readonly environment: "development" | "test" | "production",
    private readonly now: () => Date = () => new Date(),
  ) {}

  async healthCheck(): Promise<ProviderHealth & { providerId: string; checkedAt: string }> {
    this.assertRunnable();
    try {
      const result = healthSchema.safeParse(await this.registration.adapter.healthCheck(this.context()));
      if (!result.success) throw new Error("invalid health response");
      return { ...result.data, providerId: this.registration.verification.provider_id, checkedAt: this.now().toISOString() };
    } catch {
      return { healthy: false, providerId: this.registration.verification.provider_id, checkedAt: this.now().toISOString() };
    }
  }

  async search(query: unknown): Promise<ProviderPage<CanonicalContentRecord>> {
    this.assertRunnable();
    const providerId = this.registration.verification.provider_id;
    const parsedQuery = this.registration.adapter.querySchema.safeParse(query);
    if (!parsedQuery.success) throw new ProviderError(providerId, "invalid_request", "Provider search request is invalid.");

    let page: unknown;
    try {
      page = await this.registration.adapter.search(parsedQuery.data, this.context());
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(providerId, "unavailable", "Provider search failed.");
    }

    const parsedPage = providerPageSchema.safeParse(page);
    if (!parsedPage.success) throw new ProviderError(providerId, "invalid_response", "Provider search response is invalid.");
    const retrievedAt = this.now().toISOString();
    const ingestedAt = this.now().toISOString();
    const records = parsedPage.data.records.map((raw) => this.normalize(raw, { providerId, retrievedAt, ingestedAt }));
    return { records, nextCursor: parsedPage.data.nextCursor };
  }

  async fetchById(recordId: unknown): Promise<CanonicalContentRecord | null> {
    this.assertRunnable();
    const providerId = this.registration.verification.provider_id;
    const parsedId = this.registration.adapter.recordIdSchema.safeParse(recordId);
    if (!parsedId.success) throw new ProviderError(providerId, "invalid_request", "Provider record identifier is invalid.");

    let raw: unknown;
    try {
      raw = await this.registration.adapter.fetchById(parsedId.data, this.context());
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(providerId, "unavailable", "Provider record request failed.");
    }
    if (raw === null) return null;
    return this.normalize(raw, { providerId, retrievedAt: this.now().toISOString(), ingestedAt: this.now().toISOString() });
  }

  async getUsage(): Promise<ProviderUsage | null> {
    this.assertRunnable();
    const getUsage = this.registration.adapter.getUsage;
    if (!getUsage) return null;
    const result = usageSchema.safeParse(await getUsage.call(this.registration.adapter, this.context()));
    if (!result.success) throw new ProviderError(this.registration.verification.provider_id, "invalid_response", "Provider usage response is invalid.");
    return result.data;
  }

  private normalize(raw: unknown, context: NormalizationContext): CanonicalContentRecord {
    const providerId = this.registration.verification.provider_id;
    const parsedRaw = this.registration.adapter.rawRecordSchema.safeParse(raw);
    if (!parsedRaw.success) throw new ProviderError(providerId, "invalid_response", "Provider record is missing required fields or has an invalid shape.");

    try {
      const normalized = this.registration.adapter.normalize(parsedRaw.data, context);
      const record = finalizeCanonicalRecord(normalized, context);
      if (record.providerId !== providerId) throw new Error("provider mismatch");
      return canonicalContentSchema.parse(record);
    } catch {
      throw new ProviderError(providerId, "invalid_response", "Provider record could not be normalized.");
    }
  }

  private context(): ProviderContext {
    return {
      providerId: this.registration.verification.provider_id,
      request: (url, init, operation) => this.transport.request(url, init, operation),
    };
  }

  private assertRunnable() {
    const verification = this.registration.verification;
    const providerId = verification.provider_id;
    if (!this.registration.enabled) throw new ProviderError(providerId, "disabled", "Provider is disabled.");
    if (this.environment !== "production") return;

    const requiredFacts: (keyof typeof verification)[] = [
      "website", "documentation_url", "endpoint", "authentication", "request_schema", "response_schema",
      "pagination", "rate_limits", "free_quota", "commercial_use", "content_license", "attribution",
      "full_text_availability", "retention_rights", "operational_status", "last_verified_at", "verification_method", "quota_checked_at",
    ];
    const docsUrlIsHttps = verification.documentation_url !== "UNVERIFIED"
      && /^https:\/\//i.test(verification.documentation_url);
    const recentlyVerified = Date.parse(verification.last_verified_at) >= this.now().getTime() - 90 * 24 * 60 * 60 * 1_000;
    const quotaRecentlyChecked = Date.parse(verification.quota_checked_at) >= this.now().getTime() - 30 * 24 * 60 * 60 * 1_000;
    const factsVerified = requiredFacts.every((key) => verification[key] !== "UNVERIFIED");
    if (verification.production_eligibility !== "eligible" || verification.license_review_status !== "approved"
      || !factsVerified || !docsUrlIsHttps || !recentlyVerified || !quotaRecentlyChecked) {
      throw new ProviderError(providerId, "disabled", "Provider is not eligible for production use.");
    }
  }
}

export function createAdapterRuntime<Query, RawRecord>(
  registration: ProviderRegistration<Query, RawRecord>,
  options: ProviderTransportOverrides,
  environment: "development" | "test" | "production",
  now?: () => Date,
) {
  const transport = new ProviderHttpClient({
    ...options,
    providerId: registration.verification.provider_id,
    cacheTtlMs: registration.cacheTtlMs,
    minimumIntervalMs: registration.minimumIntervalMs,
    timeoutMs: registration.timeoutMs,
    maxRetries: options.maxRetries ?? 2,
    maximumResponseBytes: options.maximumResponseBytes ?? 1024 * 1024,
    logger: options.logger ?? createLogger(environment === "test" ? "silent" : "info"),
  });
  return new ProviderAdapterRuntime(registration, transport, environment, now);
}
