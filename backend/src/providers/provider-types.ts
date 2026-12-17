import type { Logger } from "pino";
import { z } from "zod";
import type { CanonicalContentRecord } from "./canonical.js";

export type LicenseReviewStatus = "approved" | "denied" | "pending" | "UNVERIFIED";
export type ProductionEligibility = "eligible" | "disabled" | "ineligible";

export type ProviderVerification = {
  provider_id: string;
  website: string | "UNVERIFIED";
  documentation_url: string | "UNVERIFIED";
  endpoint: string | "UNVERIFIED";
  authentication: string | "UNVERIFIED";
  request_schema: string | "UNVERIFIED";
  response_schema: string | "UNVERIFIED";
  pagination: string | "UNVERIFIED";
  rate_limits: string | "UNVERIFIED";
  free_quota: string | "UNVERIFIED";
  commercial_use: string | "UNVERIFIED";
  content_license: string | "UNVERIFIED";
  attribution: string | "UNVERIFIED";
  full_text_availability: string | "UNVERIFIED";
  retention_rights: string | "UNVERIFIED";
  operational_status: string | "UNVERIFIED";
  last_verified_at: string | "UNVERIFIED";
  verification_method: string | "UNVERIFIED";
  quota_checked_at: string | "UNVERIFIED";
  license_review_status: LicenseReviewStatus;
  production_eligibility: ProductionEligibility;
};

const verificationText = z.string().trim().min(1).max(2_000);
const verificationFact = z.union([verificationText, z.literal("UNVERIFIED")]);

export const providerVerificationSchema = z.object({
  provider_id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/),
  website: verificationFact,
  documentation_url: verificationFact,
  endpoint: verificationFact,
  authentication: verificationFact,
  request_schema: verificationFact,
  response_schema: verificationFact,
  pagination: verificationFact,
  rate_limits: verificationFact,
  free_quota: verificationFact,
  commercial_use: verificationFact,
  content_license: verificationFact,
  attribution: verificationFact,
  full_text_availability: verificationFact,
  retention_rights: verificationFact,
  operational_status: verificationFact,
  last_verified_at: verificationFact,
  verification_method: verificationFact,
  quota_checked_at: verificationFact,
  license_review_status: z.enum(["approved", "denied", "pending", "UNVERIFIED"]),
  production_eligibility: z.enum(["eligible", "disabled", "ineligible"]),
}).strict();

export type ProviderPage<T> = {
  records: T[];
  nextCursor: string | null;
};

export type ProviderHealth = {
  healthy: boolean;
};

export type ProviderUsage = {
  requestsRemaining: number | null;
  resetsAt: string | null;
  quotaName: string | null;
};

export type ProviderContext = {
  providerId: string;
  request: (url: string | URL, init?: RequestInit, operation?: string) => Promise<Response>;
  logger?: Logger;
};

export type NormalizationContext = {
  providerId: string;
  retrievedAt: string;
  ingestedAt: string;
};

export type ProviderAdapter<Query, RawRecord> = {
  querySchema: z.ZodType<Query>;
  recordIdSchema: z.ZodType<string>;
  rawRecordSchema: z.ZodType<RawRecord>;
  search: (query: Query, context: ProviderContext) => Promise<ProviderPage<unknown>>;
  fetchById: (recordId: string, context: ProviderContext) => Promise<unknown | null>;
  normalize: (record: RawRecord, context: NormalizationContext) => Omit<
    CanonicalContentRecord,
    "providerId" | "retrievedAt" | "ingestedAt" | "contentHash"
  >;
  healthCheck: (context: ProviderContext) => Promise<ProviderHealth>;
  getUsage?: (context: ProviderContext) => Promise<ProviderUsage>;
};

export type ProviderRegistration<Query, RawRecord> = {
  verification: ProviderVerification;
  enabled: boolean;
  cacheTtlMs: number;
  minimumIntervalMs: number;
  timeoutMs: number;
  adapter: ProviderAdapter<Query, RawRecord>;
};
