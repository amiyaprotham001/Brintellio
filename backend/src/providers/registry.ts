import { ProviderError } from "./provider-errors.js";
import { createAdapterRuntime, type ProviderAdapterRuntime, type ProviderTransportOverrides } from "./runtime.js";
import { providerVerificationSchema, type ProviderRegistration, type ProviderVerification } from "./provider-types.js";

export class ProviderRegistry {
  private readonly providers = new Map<string, ProviderRegistration<unknown, unknown>>();
  private readonly runtimes = new Map<string, ProviderAdapterRuntime<unknown, unknown>>();

  register<Query, RawRecord>(registration: ProviderRegistration<Query, RawRecord>): void {
    const id = registration.verification.provider_id;
    if (!id || this.providers.has(id)) throw new Error("Provider ID is missing or duplicated.");
    if (!providerVerificationSchema.safeParse(registration.verification).success) throw new Error("Provider verification record is invalid.");
    if (!Number.isInteger(registration.cacheTtlMs) || registration.cacheTtlMs < 0
      || !Number.isInteger(registration.minimumIntervalMs) || registration.minimumIntervalMs < 0
      || !Number.isInteger(registration.timeoutMs) || registration.timeoutMs < 1) {
      throw new Error("Provider runtime limits are invalid.");
    }
    this.providers.set(id, registration as ProviderRegistration<unknown, unknown>);
  }

  list(): ProviderVerification[] {
    return [...this.providers.values()].map(({ verification }) => ({ ...verification }));
  }

  createRuntime(
    providerId: string,
    options: ProviderTransportOverrides,
    environment: "development" | "test" | "production",
    now?: () => Date,
  ): ProviderAdapterRuntime<unknown, unknown> {
    const cacheKey = `${environment}:${providerId}`;
    const existing = this.runtimes.get(cacheKey);
    if (existing) return existing;
    const registration = this.providers.get(providerId);
    if (!registration) throw new ProviderError(providerId, "disabled", "Provider is not registered.");
    const runtime = createAdapterRuntime(registration, options, environment, now);
    this.runtimes.set(cacheKey, runtime);
    return runtime;
  }
}

// No owner-provided source is production-enabled until its full license/quota review is approved.
export const providerRegistry = new ProviderRegistry();
