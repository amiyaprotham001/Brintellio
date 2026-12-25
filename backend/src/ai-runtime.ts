import { AiGateway, type AiSourceResolver } from "./ai-gateway.js";
import { SupabaseAiEntitlements, SupabaseAiPlanUsageStore, SupabaseAiUsageStore, createSupabaseAiAuthorizer } from "./ai-repository.js";
import { aiTaskContracts } from "./ai-tasks.js";
import type { AppConfig } from "./config.js";
import { BillingRepository } from "./billing/repository.js";
import { createPrivateAiProxyExecutor } from "./private-ai-proxy.js";
import { isModelRunnable, parseVerifiedModelRegistry } from "./model-registry.js";
import { createDocumentSourceResolver, SupabaseDocumentRagRepository } from "./document-rag.js";

export function conservativeInputTokenBound(request: unknown): number {
  const serialized = JSON.stringify(request);
  if (typeof serialized !== "string") throw new Error("AI request cannot be measured safely");
  // The UTF-8 byte bound overcounts normal tokens and includes a fixed chat framing margin.
  const estimate = new TextEncoder().encode(serialized).byteLength + 128;
  if (!Number.isSafeInteger(estimate)) throw new Error("AI request cannot be measured safely");
  return estimate;
}

export function combineAiSourceResolvers(...resolvers: AiSourceResolver[]): AiSourceResolver {
  return {
    async resolve(actorId, workspaceId, references) {
      const resolved = await Promise.all(resolvers.map((resolver) => resolver.resolve(actorId, workspaceId, references)));
      const byKey = new Map(resolved.flat().map((source) => [`${source.id}\u0000${source.version}`, source]));
      const ordered = references.map((reference) => byKey.get(`${reference.id}\u0000${reference.version}`));
      return ordered.every(Boolean) ? ordered as NonNullable<typeof ordered[number]>[] : [];
    },
  };
}

export function createConfiguredAiGateway(config: AppConfig, fetcher: typeof fetch = fetch, additionalSourceResolver?: AiSourceResolver): AiGateway | null {
  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY
    || !config.AI_PROXY_BASE_URL || !config.AI_PROXY_API_KEY || !config.AI_MODEL_REGISTRY_JSON) return null;

  const registry = parseVerifiedModelRegistry(config.AI_MODEL_REGISTRY_JSON);
  const hasRunnableModel = registry.models.some((model) =>
    (Object.keys(aiTaskContracts) as Array<keyof typeof aiTaskContracts>)
      .some((task) => isModelRunnable(model, aiTaskContracts[task].capability)),
  );
  if (!hasRunnableModel) return null;

  const executor = createPrivateAiProxyExecutor({
    baseUrl: config.AI_PROXY_BASE_URL,
    apiKey: config.AI_PROXY_API_KEY,
    countTokens: async (_model, request) => conservativeInputTokenBound(request),
    fetcher,
  });
  const billing = new BillingRepository(config, fetcher);
  const documentResolver = createDocumentSourceResolver(new SupabaseDocumentRagRepository(config, fetcher));
  const sourceResolver: AiSourceResolver = additionalSourceResolver ? {
    async resolve(actorId, workspaceId, references) {
      const featureEvidence = references.filter((reference) => reference.id.startsWith("research:") || reference.id.startsWith("verify:"));
      const documents = references.filter((reference) => !reference.id.startsWith("research:") && !reference.id.startsWith("verify:"));
      const [resolvedResearch, resolvedDocuments] = await Promise.all([
        featureEvidence.length ? additionalSourceResolver.resolve(actorId, workspaceId, featureEvidence) : Promise.resolve([]),
        documents.length ? documentResolver.resolve(actorId, workspaceId, documents) : Promise.resolve([]),
      ]);
      const byKey = new Map([...resolvedResearch, ...resolvedDocuments].map((source) => [`${source.id}\u0000${source.version}`, source]));
      const ordered = references.map((reference) => byKey.get(`${reference.id}\u0000${reference.version}`));
      return ordered.every(Boolean) ? ordered as NonNullable<typeof ordered[number]>[] : [];
    },
  } : documentResolver;
  return new AiGateway({
    entitlements: new SupabaseAiEntitlements(billing),
    planUsage: new SupabaseAiPlanUsageStore(config, fetcher),
    authorize: createSupabaseAiAuthorizer(config, fetcher),
    sourceResolver,
    usage: new SupabaseAiUsageStore(config, fetcher),
    executor,
    registry,
    promptVersion: config.AI_PROMPT_VERSION,
    timeoutMs: config.AI_GATEWAY_TIMEOUT_MS,
  });
}
