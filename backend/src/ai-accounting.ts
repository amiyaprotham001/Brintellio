import { z } from "zod";
import type { ModelRegistration } from "./model-registry.js";

export const providerTokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().safe(),
  cachedInputTokens: z.number().int().nonnegative().safe().nullable(),
  outputTokens: z.number().int().nonnegative().safe(),
  actualCostMicrosUsd: z.number().int().nonnegative().safe().nullable(),
}).strict();

export type ProviderTokenUsage = z.infer<typeof providerTokenUsageSchema>;

export type AiUsageEvent = {
  actorId: string;
  workspaceId: string | null;
  requestId: string;
  task: string;
  providerId: string;
  modelId: string;
  modelVersion: string;
  keyMode: "platform" | "byok";
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  estimatedCostMicrosUsd: number | null;
  actualCostMicrosUsd: number | null;
  cacheStatus: "miss" | "hit" | "bypass";
  durationMs: number;
  errorCode: string | null;
  usageSource: "provider_reported" | "estimate" | "unavailable" | "response_cache";
  registryVersion: number;
  promptVersion: string;
};

export function estimateCostMicrosUsd(model: ModelRegistration, usage: ProviderTokenUsage): number | null {
  if (model.inputPriceMicrosPerMillion === null || model.outputPriceMicrosPerMillion === null) return null;
  if (usage.cachedInputTokens !== null && model.cachedInputPriceMicrosPerMillion === null && usage.cachedInputTokens > 0) return null;
  const regularInput = usage.inputTokens - (usage.cachedInputTokens ?? 0);
  if (regularInput < 0 || ![usage.inputTokens, usage.cachedInputTokens ?? 0, usage.outputTokens].every(Number.isSafeInteger)) return null;
  const input = (regularInput * model.inputPriceMicrosPerMillion
    + (usage.cachedInputTokens ?? 0) * (model.cachedInputPriceMicrosPerMillion ?? model.inputPriceMicrosPerMillion)) / 1_000_000;
  const output = usage.outputTokens * model.outputPriceMicrosPerMillion / 1_000_000;
  const cost = Math.ceil(input + output);
  return Number.isSafeInteger(cost) ? cost : null;
}

export function estimateMaximumCostMicrosUsd(model: ModelRegistration, inputTokens: number, outputTokens: number): number | null {
  if (model.inputPriceMicrosPerMillion === null || model.outputPriceMicrosPerMillion === null) return null;
  const cost = Math.ceil(inputTokens * model.inputPriceMicrosPerMillion / 1_000_000
    + outputTokens * model.outputPriceMicrosPerMillion / 1_000_000);
  return Number.isSafeInteger(cost) ? cost : null;
}
