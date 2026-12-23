import type { AiTaskCapability } from "./ai-tasks.js";
import { z } from "zod";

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

const capabilityStateSchema = z.enum(["verified_supported", "verified_unsupported", "not_verified"]);
const verifiedModelSchema = z.object({
  providerId: z.literal("private-ai-proxy"),
  modelId: z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9:._/-]*$/),
  modelVersion: z.string().trim().min(1).max(120),
  inputLimit: z.number().int().positive().max(1_000_000),
  outputLimit: z.number().int().positive().max(100_000),
  embeddingDimensions: z.number().int().positive().max(65_536).nullable().optional(),
  modalities: z.array(z.enum(["text", "image", "audio", "video"])).min(1).max(4),
  capabilities: z.object({
    text: capabilityStateSchema,
    structured_output: capabilityStateSchema,
    audio_output: capabilityStateSchema,
    embeddings: capabilityStateSchema,
    streaming: capabilityStateSchema,
    prompt_caching: capabilityStateSchema,
    batch: capabilityStateSchema,
  }).strict(),
  inputPriceMicrosPerMillion: z.number().int().nonnegative().safe(),
  cachedInputPriceMicrosPerMillion: z.number().int().nonnegative().safe().nullable(),
  outputPriceMicrosPerMillion: z.number().int().nonnegative().safe(),
  officialDocumentation: z.string().url().max(2_048),
  priceSource: z.string().url().max(2_048),
  verifiedAt: z.string().datetime({ offset: true }),
  availability: z.enum(["enabled", "disabled"]),
}).strict().superRefine((model, context) => {
  for (const key of ["officialDocumentation", "priceSource"] as const) {
    const source = new URL(model[key]);
    if (source.protocol !== "https:" || source.username || source.password || source.hash) {
      context.addIssue({ code: "custom", path: [key], message: "Verification sources must be clean HTTPS URLs." });
    }
  }
  if (model.capabilities.audio_output === "verified_supported") {
    context.addIssue({ code: "custom", path: ["capabilities", "audio_output"], message: "The configured proxy executor does not support audio generation." });
  }
});

const verifiedRegistrySchema = z.object({
  version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  models: z.array(verifiedModelSchema).min(1).max(32),
}).strict().superRefine((registry, context) => {
  const identifiers = new Set<string>();
  for (const [index, model] of registry.models.entries()) {
    const identifier = `${model.providerId}\u0000${model.modelId}\u0000${model.modelVersion}`;
    if (identifiers.has(identifier)) context.addIssue({ code: "custom", path: ["models", index], message: "Model registrations must be unique." });
    identifiers.add(identifier);
  }
});

export function parseVerifiedModelRegistry(value: string, now = Date.now()): ModelRegistry {
  let raw: unknown;
  try { raw = JSON.parse(value) as unknown; }
  catch { throw new Error("Verified AI model registry is invalid"); }
  const parsed = verifiedRegistrySchema.safeParse(raw);
  if (!parsed.success || parsed.data.models.some((model) => Date.parse(model.verifiedAt) > now
    || model.availability === "enabled" && Date.parse(model.verifiedAt) < now - 90 * 24 * 60 * 60 * 1_000)) {
    throw new Error("Verified AI model registry is invalid or stale");
  }
  return {
    version: parsed.data.version,
    models: parsed.data.models.map(({ embeddingDimensions, ...model }) => ({
      ...model,
      ...(embeddingDimensions === undefined ? {} : { embeddingDimensions }),
    })),
  };
}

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
