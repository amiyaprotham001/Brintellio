import { createHash } from "node:crypto";
import { ExactResponseCache, aiCacheKey } from "./ai-cache.js";
import { estimateMaximumCostMicrosUsd, estimateCostMicrosUsd, providerTokenUsageSchema, type AiUsageEvent, type ProviderTokenUsage } from "./ai-accounting.js";
import { aiTaskContracts, validateTaskInput, validateTaskOutput, type AiTask } from "./ai-tasks.js";
import { ByokService } from "./byok.js";
import { isModelRunnable, modelRegistry, type ModelRegistration, type ModelRegistry } from "./model-registry.js";
import { AiProviderError } from "./ai-provider-errors.js";
import { z } from "zod";

export type AiAuthorization = { permissionVersion: string };
export type AiSourceReference = { id: string; version: string; text?: string | undefined };
export type AiResolvedSource = { id: string; version: string; text: string };
export type AiSourceResolver = {
  resolve(actorId: string, workspaceId: string | null, sources: readonly AiSourceReference[]): Promise<readonly AiResolvedSource[]>;
};
export type AiModelResult = { output: unknown; usage?: ProviderTokenUsage };
export type AiExecutionRequest = {
  model: ModelRegistration;
  task: AiTask;
  input: unknown;
  maxOutputTokens: number;
  apiKey: Buffer | null;
  signal: AbortSignal;
};
export type AiExecutor = {
  countInputTokens(model: ModelRegistration, task: AiTask, input: unknown): Promise<number>;
  execute(request: AiExecutionRequest): Promise<AiModelResult>;
};

export type AiReservation = { id: string; duplicate: boolean };
export type AiStoredResult = {
  output: unknown;
  requestFingerprint: string;
  planReservationId: string;
  settledCostMicrosUsd: number | null;
  settlementSource: "provider_actual" | "usage_estimate" | "zero_charge" | "none";
  settlementStatus: "settled" | "released" | "ambiguous";
  event: AiUsageEvent;
};
export type AiUsageStore = {
  reserve(input: { actorId: string; workspaceId: string | null; requestId: string; estimatedCostMicrosUsd: number; keyMode: "platform" | "byok" }): Promise<AiReservation>;
  settle(input: { ownerId: string; reservationId: string; settledCostMicrosUsd: number | null; settlementSource: "provider_actual" | "usage_estimate" | "zero_charge" | "none"; status: "settled" | "released" | "ambiguous" }): Promise<void>;
  record(event: AiUsageEvent): Promise<void>;
  saveResult(input: { reservationId: string; result: AiStoredResult }): Promise<void>;
  getResult(actorId: string, requestId: string): Promise<AiStoredResult | null>;
};

export type PlanUsageStore = {
  reserve(input: { actorId: string; workspaceId: string | null; limitKey: string; units: number; idempotencyKey: string }): Promise<{ id: string; duplicate: boolean }>;
  settle(input: { ownerId: string; reservationId: string; units: number }): Promise<void>;
};

export type AiEntitlements = {
  allowsFeature(actorId: string, featureKey: string): Promise<boolean>;
  allowsModel(actorId: string, modelId: string): Promise<boolean>;
};

export type AiGatewayDependencies = {
  entitlements: AiEntitlements;
  planUsage: PlanUsageStore;
  authorize(actorId: string, workspaceId: string | null, permission: string): Promise<AiAuthorization | null>;
  sourceResolver?: AiSourceResolver;
  usage: AiUsageStore;
  executor: AiExecutor;
  byok?: ByokService;
  registry?: ModelRegistry;
  cache?: ExactResponseCache<unknown>;
  promptVersion: string;
  timeoutMs?: number;
  now?: () => number;
};

export type AiGatewayRequest = {
  actorId: string;
  workspaceId: string | null;
  requestId: string;
  task: AiTask;
  input: unknown;
  keyMode?: "platform" | "byok";
  sourceVersions?: readonly string[];
  signal?: AbortSignal;
};

export class AiGatewayError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

const MAX_OUTPUT_TOKENS: Record<AiTask, number> = {
  classify: 512, extract: 2_000, summarize: 2_000, explain: 2_000,
  research_plan: 2_000, research_synthesis: 4_000, compare_sources: 4_000,
  extract_claims: 4_000, verify_claims: 4_000, verification_assessment: 4_000, translate: 4_000,
  assistant_reply: 2_000, assistant_chat: 2_000, document_qa: 2_000, generate_audio: 2_000, embeddings: 1,
};

const citationTasks = new Set<AiTask>(["research_synthesis", "compare_sources", "extract_claims", "verify_claims", "verification_assessment", "assistant_reply", "document_qa"]);

function expectedEmbeddingCount(input: unknown): number {
  if (typeof input !== "object" || input === null) return 0;
  const value = input as { text?: unknown; items?: unknown };
  if (typeof value.text === "string" && value.text.length > 0) return 1;
  return Array.isArray(value.items) ? value.items.length : 0;
}

function citationsFor(task: AiTask, output: unknown): string[] {
  if (typeof output !== "object" || output === null) return [];
  const record = output as Record<string, unknown>;
  if (task === "research_synthesis" || task === "assistant_reply" || task === "document_qa") {
    return Array.isArray(record.citations) ? record.citations.filter((id): id is string => typeof id === "string") : [];
  }
  const collection = task === "compare_sources" ? record.comparisons
    : task === "verify_claims" || task === "extract_claims" ? record.claims : null;
  if (task === "verification_assessment") {
    const claims = record.claims;
    if (!Array.isArray(claims)) return [];
    return claims.flatMap((item) => {
      if (typeof item !== "object" || item === null) return [];
      const claim = item as Record<string, unknown>;
      return [claim.supportingSourceIds, claim.conflictingSourceIds, claim.contextSourceIds, claim.insufficientSourceIds]
        .flatMap((sources) => Array.isArray(sources) ? sources.filter((id): id is string => typeof id === "string") : []);
    });
  }
  if (!Array.isArray(collection)) return [];
  if (task === "extract_claims") {
    return collection.flatMap((item) => typeof item === "object" && item !== null && typeof (item as Record<string, unknown>).sourceId === "string"
      ? [(item as { sourceId: string }).sourceId] : []);
  }
  return collection.flatMap((item) => typeof item === "object" && item !== null && Array.isArray((item as Record<string, unknown>).sources)
    ? (item as { sources: unknown[] }).sources.filter((id): id is string => typeof id === "string") : []);
}

function citationsAreAuthorized(task: AiTask, output: unknown, allowedSourceIds: ReadonlySet<string>): boolean {
  if (!citationTasks.has(task)) return true;
  const citations = citationsFor(task, output);
  if (citations.some((id) => !allowedSourceIds.has(id))) return false;
  if ((task === "research_synthesis" || task === "assistant_reply" || task === "document_qa")
    && typeof output === "object" && output !== null && typeof (output as Record<string, unknown>).text === "string"
    && ((output as { text: string }).text.trim().length > 0) && citations.length === 0) return false;
  if (task === "compare_sources" && typeof output === "object" && output !== null && Array.isArray((output as Record<string, unknown>).comparisons)) {
    return (output as { comparisons: Array<{ sources: string[] }> }).comparisons.every((comparison) => comparison.sources.length > 0);
  }
  if (task === "verify_claims" && typeof output === "object" && output !== null && Array.isArray((output as Record<string, unknown>).claims)) {
    return (output as { claims: Array<{ status: string; sources: string[] }> }).claims.every((claim) => claim.status === "uncertain" || claim.sources.length > 0);
  }
  if (task === "verification_assessment" && typeof output === "object" && output !== null && Array.isArray((output as Record<string, unknown>).claims)) {
    return (output as { claims: Array<Record<string, unknown>> }).claims.every((claim) => {
      const supporting = Array.isArray(claim.supportingSourceIds) ? claim.supportingSourceIds : [];
      const conflicting = Array.isArray(claim.conflictingSourceIds) ? claim.conflictingSourceIds : [];
      const cited = supporting.length + conflicting.length + (Array.isArray(claim.contextSourceIds) ? claim.contextSourceIds.length : 0)
        + (Array.isArray(claim.insufficientSourceIds) ? claim.insufficientSourceIds.length : 0);
      if (supporting.length > 0 && conflicting.length > 0 && claim.status !== "uncertain") return false;
      if (claim.status === "supported") return supporting.length > 0 && conflicting.length === 0;
      if (claim.status === "contradicted") return conflicting.length > 0 && supporting.length === 0;
      return claim.status === "uncertain" && (cited > 0 || Array.isArray(claim.uncertainty) && claim.uncertainty.length > 0);
    });
  }
  return true;
}

function fingerprintRequest(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize);
    if (typeof input === "object" && input !== null) {
      return Object.fromEntries(Object.entries(input).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, normalize(item)]));
    }
    return input;
  };
  return createHash("sha256").update(JSON.stringify(normalize(value)) ?? "null").digest("hex");
}

export class AiGateway {
  private readonly registry: ModelRegistry;
  private readonly cache: ExactResponseCache<unknown>;
  private readonly now: () => number;
  private readonly timeoutMs: number;

  constructor(private readonly dependencies: AiGatewayDependencies) {
    this.registry = dependencies.registry ?? modelRegistry;
    this.cache = dependencies.cache ?? new ExactResponseCache();
    this.now = dependencies.now ?? Date.now;
    this.timeoutMs = dependencies.timeoutMs ?? 30_000;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 120_000) throw new Error("AI gateway timeout must be between 1 and 120000 milliseconds");
  }

  supportsTask(task: AiTask): boolean {
    const capability = aiTaskContracts[task].capability;
    return this.registry.models.some((model) => isModelRunnable(model, capability, this.now()));
  }

  private async finalizeStoredResult(ownerId: string, reservationId: string, result: AiStoredResult): Promise<void> {
    try {
      await this.dependencies.usage.settle({
        ownerId,
        reservationId,
        settledCostMicrosUsd: result.settledCostMicrosUsd,
        settlementSource: result.settlementSource,
        status: result.settlementStatus,
      });
      await this.dependencies.planUsage.settle({ ownerId, reservationId: result.planReservationId, units: 1 });
      await this.dependencies.usage.record(result.event);
    } catch {
      throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "AI usage accounting could not be completed.");
    }
  }

  private async replayStoredResult(
    request: AiGatewayRequest,
    models: readonly ModelRegistration[],
    reservationId: string,
    cacheKey: string,
    requestFingerprint: string,
    input: unknown,
    allowedSourceIds: ReadonlySet<string>,
  ): Promise<{ output: unknown; cacheStatus: "hit" | "miss" }> {
    let stored: AiStoredResult | null;
    try { stored = await this.dependencies.usage.getResult(request.actorId, request.requestId); }
    catch { throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "AI request status could not be recovered."); }
    if (!stored) throw new AiGatewayError("DUPLICATE_REQUEST", "This AI request is still processing or could not be recovered.");
    if (!/^[0-9a-f]{64}$/.test(stored.requestFingerprint)) {
      throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "Stored AI result has no verified request fingerprint.");
    }
    if (stored.requestFingerprint !== requestFingerprint) {
      throw new AiGatewayError("IDEMPOTENCY_CONFLICT", "This request ID was already used with different AI input.");
    }
    const output = validateTaskOutput(request.task, stored.output);
    const storedModel = models.find((model) => model.providerId === stored.event.providerId
      && model.modelId === stored.event.modelId && model.modelVersion === stored.event.modelVersion);
    const resultStateValid = ["settled", "released", "ambiguous"].includes(stored.settlementStatus)
      && ["provider_actual", "usage_estimate", "zero_charge", "none"].includes(stored.settlementSource)
      && (stored.settlementStatus === "settled"
        ? stored.settledCostMicrosUsd !== null && stored.settlementSource !== "none"
        : stored.settledCostMicrosUsd === null && stored.settlementSource === "none");
    if (!output.success || !/^[0-9a-f]{64}$/.test(stored.requestFingerprint) || !z.string().uuid().safeParse(stored.planReservationId).success
      || stored.event.actorId !== request.actorId || stored.event.requestId !== request.requestId
      || stored.event.task !== request.task || !storedModel || !resultStateValid
      || !citationsAreAuthorized(request.task, output.data, allowedSourceIds)) {
      throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "Stored AI result failed integrity validation.");
    }
    if (request.task === "embeddings") {
      const embeddings = output.data as { vectors: number[][]; dimensions: number };
      if (embeddings.vectors.length !== expectedEmbeddingCount(input) || embeddings.vectors.some((vector) => vector.length !== embeddings.dimensions)
        || (storedModel.embeddingDimensions != null && embeddings.dimensions !== storedModel.embeddingDimensions)) {
        throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "Stored AI result failed integrity validation.");
      }
    }
    await this.finalizeStoredResult(request.actorId, reservationId, stored);
    if (stored.event.cacheStatus === "miss" && aiTaskContracts[request.task].cache === "exact") this.cache.set(cacheKey, output.data);
    return { output: output.data, cacheStatus: stored.event.cacheStatus === "hit" ? "hit" : "miss" };
  }

  async run(request: AiGatewayRequest): Promise<{ output: unknown; cacheStatus: "hit" | "miss" }> {
    if (!z.string().uuid().safeParse(request.requestId).success
      || !z.string().uuid().safeParse(request.actorId).success
      || (request.workspaceId !== null && !z.string().uuid().safeParse(request.workspaceId).success)) {
      throw new AiGatewayError("INVALID_REQUEST", "AI request identity is invalid.");
    }
    const contract = aiTaskContracts[request.task];
    const parsedInput = validateTaskInput(request.task, request.input);
    if (!parsedInput.success) throw new AiGatewayError("INVALID_TASK_INPUT", "AI task input is invalid.");
    let input = parsedInput.data;

    const keyMode = request.keyMode ?? "platform";
    if (!await this.dependencies.entitlements.allowsFeature(request.actorId, contract.permission)) {
      throw new AiGatewayError("FEATURE_NOT_AVAILABLE", "This AI feature is not enabled for the account.");
    }
    if (keyMode === "byok" && (!await this.dependencies.entitlements.allowsFeature(request.actorId, "byok") || !this.dependencies.byok)) {
      throw new AiGatewayError("BYOK_NOT_AVAILABLE", "Personal provider keys are not available for this account.");
    }
    const authorization = await this.dependencies.authorize(request.actorId, request.workspaceId, contract.permission);
    if (!authorization) throw new AiGatewayError("FORBIDDEN", "This AI task is not permitted for the requested workspace.");
    const sourceReferences = input.sources ?? [];
    if (citationTasks.has(request.task) && sourceReferences.length === 0) {
      throw new AiGatewayError("SOURCE_REQUIRED", "This AI task requires authorized source material.");
    }
    const allowedSourceIds = new Set<string>();
    if (sourceReferences.length > 0) {
      if (!this.dependencies.sourceResolver) throw new AiGatewayError("SOURCES_UNAVAILABLE", "Authorized AI sources are not configured.");
      let resolved: readonly AiResolvedSource[];
      try { resolved = await this.dependencies.sourceResolver.resolve(request.actorId, request.workspaceId, sourceReferences); }
      catch { throw new AiGatewayError("SOURCES_UNAVAILABLE", "Authorized AI sources are not available."); }
      const referenceKeys = new Set(sourceReferences.map((source) => `${source.id}\u0000${source.version}`));
      const resolvedKeys = new Set(resolved.map((source) => `${source.id}\u0000${source.version}`));
      if (resolved.length !== sourceReferences.length || referenceKeys.size !== sourceReferences.length
        || resolvedKeys.size !== resolved.length || sourceReferences.some((source) => !resolvedKeys.has(`${source.id}\u0000${source.version}`))
        || resolved.some((source) => typeof source.text !== "string" || source.text.length === 0 || source.text.length > 80_000)) {
        throw new AiGatewayError("SOURCE_UNAVAILABLE", "One or more requested sources are unavailable.");
      }
      const canonicalSources = sourceReferences.map((reference) => resolved.find((source) => source.id === reference.id && source.version === reference.version)!);
      const normalizedInput = validateTaskInput(request.task, { ...input, sources: canonicalSources });
      if (!normalizedInput.success) throw new AiGatewayError("SOURCE_UNAVAILABLE", "One or more requested sources are unavailable.");
      input = normalizedInput.data;
      for (const source of canonicalSources) allowedSourceIds.add(source.id);
    }
    const runnable = this.registry.models.filter((model) => isModelRunnable(model, contract.capability));
    const modelAccess = await Promise.all(runnable.map((model) => this.dependencies.entitlements.allowsModel(request.actorId, model.modelId)));
    const available = runnable.filter((_, index) => modelAccess[index]);
    if (available.length === 0) throw new AiGatewayError("MODEL_UNAVAILABLE", "No verified model is enabled for this AI task.");
    const candidates: Array<{ model: ModelRegistration; inputTokens: number; maxOutputTokens: number; maxCost: number }> = [];
    for (const model of available) {
      const inputTokens = await this.dependencies.executor.countInputTokens(model, request.task, input);
      if (!Number.isSafeInteger(inputTokens) || inputTokens < 0) {
        throw new AiGatewayError("CONTEXT_LIMIT", "AI task input could not be measured safely.");
      }
      if (inputTokens > contract.contextBudget || inputTokens > model.inputLimit!) continue;
      const maxOutputTokens = Math.min(MAX_OUTPUT_TOKENS[request.task], model.outputLimit!);
      const maxCost = estimateMaximumCostMicrosUsd(model, inputTokens, maxOutputTokens);
      if (maxCost === null) throw new AiGatewayError("PRICE_UNAVAILABLE", "Verified model pricing is unavailable.");
      candidates.push({ model, inputTokens, maxOutputTokens, maxCost });
    }
    if (candidates.length === 0) {
      throw new AiGatewayError("CONTEXT_LIMIT", "AI task input exceeds the verified context limit.");
    }
    let model = candidates[0]!.model;
    let maxOutputTokens = candidates[0]!.maxOutputTokens;

    const cacheKey = aiCacheKey({
      actorId: request.actorId,
      workspaceId: request.workspaceId,
      permissionVersion: authorization.permissionVersion,
      promptVersion: this.dependencies.promptVersion,
      sourceVersions: input.sources?.map((source) => `${source.id}:${source.version}`) ?? [],
      task: request.task,
      modelKey: `${candidates.map(({ model: candidate }) => `${candidate.providerId}:${candidate.modelId}:${candidate.modelVersion}`).join(",")}:${keyMode}`,
      registryVersion: this.registry.version,
    }, input);
    const requestFingerprint = fingerprintRequest({
      actorId: request.actorId,
      workspaceId: request.workspaceId,
      task: request.task,
      keyMode,
      input,
    });

    let cachedOutput: unknown;
    if (contract.cache === "exact") {
      const cached = this.cache.get(cacheKey);
      if (cached !== undefined) {
        const parsed = validateTaskOutput(request.task, cached);
        if (parsed.success) cachedOutput = parsed.data;
        else this.cache.invalidate(cacheKey);
      }
    }

    const estimatedCost = cachedOutput === undefined ? Math.max(...candidates.map((candidate) => candidate.maxCost)) : 0;
    const reservation = await this.dependencies.usage.reserve({
      actorId: request.actorId,
      workspaceId: request.workspaceId,
      requestId: request.requestId,
      estimatedCostMicrosUsd: keyMode === "platform" ? estimatedCost : 0,
      keyMode,
    });
    if (reservation.duplicate) return this.replayStoredResult(request, candidates.map((candidate) => candidate.model), reservation.id, cacheKey, requestFingerprint, input, allowedSourceIds);

    let planUsage: { id: string; duplicate: boolean };
    try {
      planUsage = await this.dependencies.planUsage.reserve({
        actorId: request.actorId,
        workspaceId: request.workspaceId,
        limitKey: contract.permission,
        units: 1,
        idempotencyKey: request.requestId,
      });
      if (planUsage.duplicate) throw new AiGatewayError("DUPLICATE_REQUEST", "This AI request has already been processed.");
    } catch (error) {
      await this.dependencies.usage.settle({ ownerId: request.actorId, reservationId: reservation.id, settledCostMicrosUsd: 0, settlementSource: "none", status: "released" });
      if (error instanceof AiGatewayError) throw error;
      throw new AiGatewayError("USAGE_LIMIT", "The account usage limit is unavailable or exhausted.");
    }

    if (cachedOutput !== undefined) {
      const result: AiStoredResult = {
        output: cachedOutput,
        requestFingerprint,
        planReservationId: planUsage.id,
        settledCostMicrosUsd: null,
        settlementSource: "none",
        settlementStatus: "released",
        event: this.event(request, model, keyMode, "hit", "response_cache", null, null, null, 0, 0, 0),
      };
      try {
        await this.dependencies.usage.saveResult({ reservationId: reservation.id, result });
        await this.finalizeStoredResult(request.actorId, reservation.id, result);
      } catch (error) {
        if (error instanceof AiGatewayError) throw error;
        throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "AI usage accounting could not be completed.");
      }
      return { output: cachedOutput, cacheStatus: "hit" };
    }

    const startedAt = this.now();
    let providerResult: AiModelResult | undefined;
    let providerAttempted = false;
    let resultPersisted = false;
    let executionSignal: AbortSignal | undefined;
    try {
      const signal = request.signal
        ? AbortSignal.any([request.signal, AbortSignal.timeout(this.timeoutMs)])
        : AbortSignal.timeout(this.timeoutMs);
      executionSignal = signal;
      let rawResult: AiModelResult | undefined;
      for (const [index, candidate] of candidates.entries()) {
        model = candidate.model;
        maxOutputTokens = candidate.maxOutputTokens;
        const execute = (apiKey: Buffer | null) => {
          if (signal.aborted) throw new AiGatewayError("REQUEST_CANCELLED", "AI request was cancelled before provider execution.");
          providerAttempted = true;
          return this.dependencies.executor.execute({ model, task: request.task, input, maxOutputTokens, apiKey, signal });
        };
        try {
          rawResult = keyMode === "byok"
            ? await this.dependencies.byok!.withCredential(request.actorId, model.providerId, execute)
            : await execute(null);
          break;
        } catch (error) {
          if (error instanceof AiProviderError && error.safeToFallback && index < candidates.length - 1 && !signal.aborted) continue;
          if (error instanceof AiProviderError) throw new AiGatewayError("PROVIDER_FAILURE", "AI provider request failed.");
          throw error;
        }
      }
      if (!rawResult) throw new AiGatewayError("PROVIDER_FAILURE", "AI provider request failed.");
      providerResult = { output: rawResult.output };
      if (rawResult.usage) {
        const parsedUsage = providerTokenUsageSchema.safeParse(rawResult.usage);
        if (!parsedUsage.success || (parsedUsage.data.cachedInputTokens !== null && parsedUsage.data.cachedInputTokens > parsedUsage.data.inputTokens)) {
          throw new AiGatewayError("INVALID_PROVIDER_USAGE", "AI provider returned invalid usage data.");
        }
        providerResult = { output: rawResult.output, usage: parsedUsage.data };
      }
      if (signal.aborted) throw new AiGatewayError("REQUEST_CANCELLED", "AI request was cancelled.");

      const output = validateTaskOutput(request.task, providerResult.output);
      if (!output.success) throw new AiGatewayError("INVALID_MODEL_OUTPUT", "AI provider returned output that did not match the task contract.");
      if (!citationsAreAuthorized(request.task, output.data, allowedSourceIds)) {
        throw new AiGatewayError("INVALID_MODEL_CITATION", "AI provider returned a citation outside the authorized source set.");
      }
      if (request.task === "embeddings") {
        const embeddingOutput = output.data as { vectors: number[][]; dimensions: number };
        const expectedCount = expectedEmbeddingCount(input);
        if (expectedCount === 0 || embeddingOutput.vectors.length !== expectedCount
          || embeddingOutput.vectors.some((vector) => vector.length !== embeddingOutput.dimensions)
          || (model.embeddingDimensions != null && embeddingOutput.dimensions !== model.embeddingDimensions)) {
          throw new AiGatewayError("INVALID_MODEL_OUTPUT", "AI provider returned an invalid embedding result.");
        }
      }
      const estimatedFromUsage = providerResult.usage ? estimateCostMicrosUsd(model, providerResult.usage) : null;
      const actualCost = providerResult.usage?.actualCostMicrosUsd ?? null;
      const settlementCost = actualCost ?? estimatedFromUsage;
      const settlementStatus = settlementCost === null ? "ambiguous" : "settled";
      const settlementSource = settlementStatus === "ambiguous" ? "none" : keyMode === "byok" ? "zero_charge" : actualCost !== null ? "provider_actual" : "usage_estimate";
      const result: AiStoredResult = {
        output: output.data,
        requestFingerprint,
        planReservationId: planUsage.id,
        settledCostMicrosUsd: settlementStatus === "ambiguous" ? null : keyMode === "platform" ? settlementCost : 0,
        settlementSource,
        settlementStatus,
        event: this.event(request, model, keyMode, "miss", providerResult.usage ? "provider_reported" : "unavailable", providerResult.usage?.inputTokens ?? null, providerResult.usage?.cachedInputTokens ?? null, providerResult.usage?.outputTokens ?? null, estimatedFromUsage ?? estimatedCost, actualCost, this.now() - startedAt, settlementCost === null ? "USAGE_UNAVAILABLE" : null),
      };
      await this.dependencies.usage.saveResult({ reservationId: reservation.id, result });
      resultPersisted = true;
      await this.finalizeStoredResult(request.actorId, reservation.id, result);
      if (contract.cache === "exact") this.cache.set(cacheKey, output.data);
      return { output: output.data, cacheStatus: "miss" };
    } catch (error) {
      if (resultPersisted) {
        throw new AiGatewayError("ACCOUNTING_UNAVAILABLE", "AI usage accounting could not be completed.");
      }
      const usage = providerResult?.usage;
      const actualCost = usage?.actualCostMicrosUsd ?? null;
      const estimatedFromUsage = usage ? estimateCostMicrosUsd(model, usage) : null;
      const settlementCost = actualCost ?? estimatedFromUsage;
      try {
        await this.dependencies.usage.settle({
          ownerId: request.actorId,
          reservationId: reservation.id,
          settledCostMicrosUsd: keyMode === "platform" && providerAttempted ? settlementCost : 0,
          settlementSource: !providerAttempted ? "none" : settlementCost === null ? "none" : keyMode === "byok" ? "zero_charge" : actualCost !== null ? "provider_actual" : "usage_estimate",
          status: !providerAttempted ? "released" : settlementCost === null ? "ambiguous" : "settled",
        });
      } finally {
        await this.dependencies.planUsage.settle({ ownerId: request.actorId, reservationId: planUsage.id, units: providerAttempted ? 1 : 0 });
      }
      await this.dependencies.usage.record(this.event(request, model, keyMode, "miss", usage ? "provider_reported" : "unavailable", usage?.inputTokens ?? null, usage?.cachedInputTokens ?? null, usage?.outputTokens ?? null, estimatedFromUsage ?? estimatedCost, actualCost, this.now() - startedAt, error instanceof AiGatewayError ? error.code : "PROVIDER_FAILURE"));
      if (error instanceof AiGatewayError) throw error;
      if (executionSignal?.aborted) {
        const code = request.signal?.aborted ? "REQUEST_CANCELLED" : "PROVIDER_TIMEOUT";
        throw new AiGatewayError(code, code === "REQUEST_CANCELLED" ? "AI request was cancelled." : "AI provider request timed out.");
      }
      throw new AiGatewayError("PROVIDER_FAILURE", "AI provider request failed.");
    }
  }

  private event(
    request: AiGatewayRequest,
    model: ModelRegistration,
    keyMode: "platform" | "byok",
    cacheStatus: AiUsageEvent["cacheStatus"],
    usageSource: AiUsageEvent["usageSource"],
    inputTokens: number | null,
    cachedInputTokens: number | null,
    outputTokens: number | null,
    estimatedCostMicrosUsd: number | null,
    actualCostMicrosUsd: number | null,
    durationMs: number,
    errorCode: string | null = null,
  ): AiUsageEvent {
    return {
      actorId: request.actorId,
      workspaceId: request.workspaceId,
      requestId: request.requestId,
      task: request.task,
      providerId: model.providerId,
      modelId: model.modelId,
      modelVersion: model.modelVersion,
      keyMode,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      estimatedCostMicrosUsd,
      actualCostMicrosUsd,
      cacheStatus,
      durationMs,
      errorCode,
      usageSource,
      registryVersion: this.registry.version,
      promptVersion: this.dependencies.promptVersion,
    };
  }
}
