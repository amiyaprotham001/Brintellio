import type { AiTaskCapability } from "./ai-tasks.js";

export type CapabilityState = "verified_supported" | "verified_unsupported" | "not_verified";

export type ModelRegistration = {
  providerId: string;
  modelId: string;
  modelVersion: string;
  inputLimit: number | null;
  outputLimit: number | null;
  embeddingDimensions?: number | null;
  modalities: readonly string[];
  capabilities: Readonly<Record<AiTaskCapability | "streaming" | "prompt_caching" | "batch", CapabilityState>>;
  inputPriceMicrosPerMillion: number | null;
  cachedInputPriceMicrosPerMillion: number | null;
  outputPriceMicrosPerMillion: number | null;
  officialDocumentation: string | null;
  priceSource: string | null;
  verifiedAt: string | null;
  availability: "enabled" | "disabled";
};

export type ModelRegistry = { version: number; models: readonly ModelRegistration[] };

// No model/provider has passed the repository's verification and owner-approval gates.
export const modelRegistry: ModelRegistry = { version: 1, models: [] };

export function isModelRunnable(model: ModelRegistration, capability: AiTaskCapability, now = Date.now()): boolean {
  const verifiedAt = model.verifiedAt === null ? Number.NaN : Date.parse(model.verifiedAt);
  const docsAreHttps = model.officialDocumentation !== null && /^https:\/\//i.test(model.officialDocumentation)
    && model.priceSource !== null && /^https:\/\//i.test(model.priceSource);
  return model.availability === "enabled"
    && model.capabilities[capability] === "verified_supported"
    && model.inputLimit !== null && Number.isSafeInteger(model.inputLimit) && model.inputLimit > 0
    && model.outputLimit !== null && Number.isSafeInteger(model.outputLimit) && model.outputLimit > 0
    && model.inputPriceMicrosPerMillion !== null && Number.isSafeInteger(model.inputPriceMicrosPerMillion) && model.inputPriceMicrosPerMillion >= 0
    && (model.cachedInputPriceMicrosPerMillion === null || (Number.isSafeInteger(model.cachedInputPriceMicrosPerMillion) && model.cachedInputPriceMicrosPerMillion >= 0))
    && model.outputPriceMicrosPerMillion !== null && Number.isSafeInteger(model.outputPriceMicrosPerMillion) && model.outputPriceMicrosPerMillion >= 0
    && docsAreHttps
    && Number.isFinite(verifiedAt) && verifiedAt <= now && verifiedAt >= now - 90 * 24 * 60 * 60 * 1_000;
}
