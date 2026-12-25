import { z } from "zod";
import type { AiGateway } from "../ai-gateway.js";
import { JobExecutionError, type JobHandler } from "../jobs/contracts.js";
import { retrieveResearchSources, type ResearchSourceRecord } from "../research/sources.js";
import type { SupabaseVerificationRepository } from "./repository.js";

const inputSchema = z.object({ workflowId: z.string().uuid() }).strict();
const outputSchema = z.object({ claims: z.array(z.object({
  index: z.number().int().min(0).max(4),
  status: z.enum(["supported", "contradicted", "uncertain"]),
  supportingSourceIds: z.array(z.string()).max(12),
  conflictingSourceIds: z.array(z.string()).max(12),
  contextSourceIds: z.array(z.string()).max(12),
  insufficientSourceIds: z.array(z.string()).max(12),
  uncertainty: z.array(z.string()).max(8),
  confidence: z.enum(["moderate", "low", "not_assessed"]),
}).strict()).max(5) }).strict();

type Assertion = { index: number; text: string };
type VerificationSource = ResearchSourceRecord & {
  referenceId: string;
  relatedAssertions: number[];
  role: "primary" | "secondary" | "unclassified";
  quality: string;
  qualityMethod: string;
};
type Assessment = z.infer<typeof outputSchema>["claims"][number];

function decomposeClaim(claim: string): Assertion[] {
  const sentences = claim.split(/(?<=[.!?;])\s+|\n+/u).map((part) => part.trim()).filter(Boolean);
  const clauses = sentences.flatMap((sentence) => sentence.split(/\s+(?:and|but|whereas|while|although|এবং|কিন্তু)\s+(?=(?:the|it|they|this|that|these|those|he|she|[a-z][\w'-]+|[\u0980-\u09ff]+)\s+(?:is|are|was|were|has|have|had|will|can|could|does|did|shows?|contains?|causes?|increases?|decreases?|হয়|ছিল|করেছে|করবে|আছে|নেই|হবে)\b)/iu).map((part) => part.trim()).filter(Boolean));
  const bounded = clauses.length <= 5 ? clauses : [...clauses.slice(0, 4), clauses.slice(4).join("; ")];
  return bounded.map((text, index) => ({ index, text }));
}

function sourceQuality(source: ResearchSourceRecord): Pick<VerificationSource, "role" | "quality" | "qualityMethod"> {
  const type = source.publicationType?.toLowerCase() ?? "";
  if (source.providerId === "wikipedia" || /(?:systematic[- ]review|meta[- ]analysis|review-article)/.test(type)) {
    return {
      role: "secondary",
      quality: "Secondary source",
      qualityMethod: source.providerId === "wikipedia" ? "Encyclopedia provider classification; underlying sources were not individually reviewed." : "Review-type metadata from the provider record; review methodology was not independently assessed.",
    };
  }
  if (/(?:^|[-_ ])dataset(?:$|[-_ ])/.test(type)) {
    return { role: "primary", quality: "Primary data record", qualityMethod: "Provider metadata labels this record as a dataset; data provenance and collection methodology were not independently audited." };
  }
  return {
    role: "unclassified",
    quality: "Primary/secondary role unclassified",
    qualityMethod: "The provider supplies an indexed abstract and metadata, which do not establish whether the work is primary research, independently peer reviewed, or methodologically sound.",
  };
}

function confidenceFor(assessment: Assessment, sources: readonly VerificationSource[]): "moderate" | "low" | "not_assessed" {
  const citedIds = new Set([
    ...assessment.supportingSourceIds,
    ...assessment.conflictingSourceIds,
    ...assessment.contextSourceIds,
    ...assessment.insufficientSourceIds,
  ]);
  const cited = sources.filter((source) => citedIds.has(source.referenceId) && source.relatedAssertions.includes(assessment.index));
  const affirmative = cited.filter((source) => assessment.supportingSourceIds.includes(source.referenceId) || assessment.conflictingSourceIds.includes(source.referenceId));
  if (!affirmative.length || assessment.status === "uncertain" && !assessment.supportingSourceIds.length && !assessment.conflictingSourceIds.length) return "not_assessed";
  const hasOpposingEvidence = assessment.supportingSourceIds.length > 0 && assessment.conflictingSourceIds.length > 0;
  if (hasOpposingEvidence || assessment.confidence !== "moderate") return "low";
  const providerCount = new Set(affirmative.map((source) => source.providerId)).size;
  const sourceCount = new Set(affirmative.map((source) => source.id)).size;
  return sourceCount >= 2 && providerCount >= 2 ? "moderate" : "low";
}

function assessmentFor(statuses: Array<Assessment["status"]>, evidence: Array<{ kind: string }>) {
  const supporting = statuses.includes("supported") || evidence.some((item) => item.kind === "supporting");
  const conflicting = statuses.includes("contradicted") || evidence.some((item) => item.kind === "conflicting");
  const uncertain = statuses.includes("uncertain");
  if (supporting && conflicting || uncertain && (supporting || conflicting)) return "mixed" as const;
  if (supporting) return "supported" as const;
  if (conflicting) return "disputed" as const;
  return "insufficient_information" as const;
}

function evidenceFor(assessment: Assessment, group: keyof Pick<Assessment, "supportingSourceIds" | "conflictingSourceIds" | "contextSourceIds" | "insufficientSourceIds">, assertion: Assertion, sources: readonly VerificationSource[]) {
  const ids = new Set(assessment[group]);
  const kind = group === "supportingSourceIds" ? "supporting"
    : group === "conflictingSourceIds" ? "conflicting"
      : group === "insufficientSourceIds" ? "insufficient" : "context";
  return sources.flatMap((source) => ids.has(source.referenceId) && source.relatedAssertions.includes(assertion.index)
    ? [{
      statement: `${assertion.text}: ${source.material.slice(0, 3_000)}`,
      kind,
      quality: `${source.quality}. ${source.qualityMethod}`,
      sourceIds: [source.id],
    }]
    : []);
}

function deterministicEvidence(assertions: Assertion[], sources: readonly VerificationSource[]) {
  return sources.flatMap((source) => source.relatedAssertions.map((index) => {
    const assertion = assertions[index];
    return assertion ? {
      statement: `${assertion.text}: ${source.material.slice(0, 3_000)}`,
      kind: "context",
      quality: `${source.quality}. ${source.qualityMethod}`,
      sourceIds: [source.id],
    } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null));
}

export function createVerificationJobHandler(input: {
  repository: SupabaseVerificationRepository;
  gateway: AiGateway;
  fetcher?: typeof fetch;
  now?: () => Date;
  openAlexApiKey?: string;
}): JobHandler {
  return async ({ job, workerId, signal, reportProgress }) => {
    const parsed = inputSchema.safeParse(job.inputRef);
    if (!parsed.success || !job.ownerId || !job.workspaceId) throw new JobExecutionError({ category: "invalid_input", retryable: false });
    const row = await input.repository.getWorkflow(job.ownerId, parsed.data.workflowId);
    if (!row || row.workspace_id !== job.workspaceId) throw new JobExecutionError({ category: "unauthorized", retryable: false });
    const claim = typeof row.input.claim === "string" ? row.input.claim : "";
    const assertions = decomposeClaim(claim);
    const limitations = [
      "This is an evidence review, not an absolute truth verdict or professional advice.",
      "Only provider-returned abstracts and short excerpts were reviewed; full texts were not fetched.",
      "Primary/secondary role, peer-review status, source methods, and factual accuracy are unverified unless explicitly stated by provider metadata.",
    ];

    try {
    await input.repository.updateState({ workflowId: row.id, jobId: job.id, workerId, status: "running" });
    await reportProgress({ phase: "decomposing_claim", completed: 0, total: 4 });
    signal.throwIfAborted();

    const providerFailures = new Set<string>();
    const sourcesByUrl = new Map<string, VerificationSource>();
    await Promise.all(assertions.map(async (assertion) => {
      const retrieval = await retrieveResearchSources({
        question: assertions.length > 1 ? `${claim} Assertion: ${assertion.text}` : claim,
        scope: { resourceTypes: ["web", "academic"] },
        depth: "quick",
        signal,
        ...(input.fetcher ? { fetcher: input.fetcher } : {}),
        ...(input.now ? { now: input.now } : {}),
        ...(input.openAlexApiKey ? { openAlexApiKey: input.openAlexApiKey } : {}),
      });
      for (const provider of retrieval.failedProviders) providerFailures.add(provider);
      for (const source of retrieval.sources.slice(0, 3)) {
        const key = source.url.toLocaleLowerCase();
        const existing = sourcesByUrl.get(key);
        if (existing) {
          if (!existing.relatedAssertions.includes(assertion.index)) existing.relatedAssertions.push(assertion.index);
          continue;
        }
        if (sourcesByUrl.size >= 15) continue;
        const quality = sourceQuality(source);
        const index = sourcesByUrl.size;
        sourcesByUrl.set(key, {
          ...source,
          material: source.material.slice(0, 3_000),
          referenceId: `verify:${row.id}:${index}`,
          relatedAssertions: [assertion.index],
          ...quality,
        });
      }
    }));
    signal.throwIfAborted();
    const sources = [...sourcesByUrl.values()];
    if (providerFailures.size) limitations.push(`Some independent source providers were unavailable: ${[...providerFailures].sort().join(", ")}.`);
    if (sources.length === 0) limitations.push("No usable independent source excerpts were returned for this claim.");
    const intermediate = { claim, assertions, sources, evidence: [], uncertainty: [], limitations };
    await input.repository.updateState({ workflowId: row.id, jobId: job.id, workerId, status: "running", result: intermediate });
    await reportProgress({ phase: "assessing_evidence", completed: 2, total: 4 });
    signal.throwIfAborted();

    let assessments: Assessment[] = [];
    let aiAssessmentIncomplete = false;
    if (sources.length) {
      try {
        const response = await input.gateway.run({
          actorId: row.owner_id,
          workspaceId: row.workspace_id,
          requestId: job.id,
          task: "verification_assessment",
          input: {
            text: JSON.stringify({
              task: "Assess every assertion against the supplied excerpts. Make an independent support and falsification pass. Use supported only for direct support, contradicted only for direct conflict, and uncertain for conflicting, indirect, or insufficient evidence. Cite only excerpt identifiers assigned to that assertion. Do not use memory, browsing, or other sources.",
              originalClaim: claim,
              assertions: assertions.map((assertion) => ({
                index: assertion.index,
                text: assertion.text,
                sourceIds: sources.filter((source) => source.relatedAssertions.includes(assertion.index)).map((source) => source.referenceId),
              })),
            }),
            sources: sources.map((source) => ({ id: source.referenceId, version: source.version })),
            options: { maxClaims: assertions.length, confidence: "qualitative evidence sufficiency; never probability" },
          },
          keyMode: "platform",
          signal,
        });
        const output = outputSchema.safeParse(response.output);
        if (!output.success) throw new Error("VERIFY_ASSESSMENT_OUTPUT_INVALID");
        const seen = new Set<number>();
        for (const assessment of output.data.claims) {
          if (seen.has(assessment.index) || !assertions[assessment.index]) throw new Error("VERIFY_ASSESSMENT_INDEX_INVALID");
          seen.add(assessment.index);
          const eligibleIds = new Set(sources.filter((source) => source.relatedAssertions.includes(assessment.index)).map((source) => source.referenceId));
          const citations = [assessment.supportingSourceIds, assessment.conflictingSourceIds, assessment.contextSourceIds, assessment.insufficientSourceIds].flat();
          if (citations.some((id) => !eligibleIds.has(id))) throw new Error("VERIFY_CITATION_SCOPE_INVALID");
          if (assessment.status === "supported" && assessment.supportingSourceIds.length === 0
            || assessment.status === "contradicted" && assessment.conflictingSourceIds.length === 0
            || assessment.status !== "uncertain" && assessment.supportingSourceIds.length > 0 && assessment.conflictingSourceIds.length > 0) {
            throw new Error("VERIFY_ASSESSMENT_EVIDENCE_INVALID");
          }
        }
        assessments = output.data.claims;
        if (seen.size !== assertions.length) aiAssessmentIncomplete = true;
      } catch {
        if (signal.aborted) throw signal.reason;
        aiAssessmentIncomplete = true;
      }
    } else {
      aiAssessmentIncomplete = true;
    }

    const evidence: ReturnType<typeof evidenceFor> = [];
    const uncertainty: string[] = [];
    const statuses: Assessment["status"][] = [];
    const claimConfidences: Array<"moderate" | "low" | "not_assessed"> = [];
    for (const assertion of assertions) {
      const assessment = assessments.find((item) => item.index === assertion.index);
      if (!assessment) {
        statuses.push("uncertain");
        claimConfidences.push("not_assessed");
        uncertainty.push(`No complete model assessment was returned for assertion ${assertion.index + 1}.`);
        continue;
      }
      statuses.push(assessment.status);
      claimConfidences.push(confidenceFor(assessment, sources));
      for (const group of ["supportingSourceIds", "conflictingSourceIds", "contextSourceIds", "insufficientSourceIds"] as const) {
        evidence.push(...evidenceFor(assessment, group, assertion, sources));
      }
      uncertainty.push(...assessment.uncertainty.map((item) => `Assertion ${assertion.index + 1}: ${item}`));
      if (assessment.status === "uncertain" && assessment.supportingSourceIds.length && assessment.conflictingSourceIds.length) {
        uncertainty.push(`Assertion ${assertion.index + 1} has sources the service classified as supporting and conflicting.`);
      }
    }
    if (aiAssessmentIncomplete) {
      limitations.push("The structured assessment was incomplete or unavailable; retrieved sources are shown as context and no missing verdict was inferred.");
      evidence.push(...deterministicEvidence(assertions, sources));
    }
    if (sources.some((source) => source.role === "unclassified")) limitations.push("Some scholarly records could not be classified as primary or secondary from available provider metadata.");
    const assessment = aiAssessmentIncomplete && assessments.length === 0 ? "insufficient_information" : assessmentFor(statuses, evidence);
    const confidence = claimConfidences.every((value) => value === "not_assessed")
      ? "not_assessed"
      : claimConfidences.includes("low") || claimConfidences.includes("not_assessed") || assessment === "mixed" ? "low" : "moderate";
    const confidenceMethod = "Qualitative only: considers cited excerpt count, provider diversity, and contradictory evidence. It is not a probability or a measure of truth; high confidence is not reported.";
    const summary = assessment === "supported" ? "The supplied independent excerpts support the assessed claim segments; source coverage and methods remain limited."
      : assessment === "disputed" ? "The supplied independent excerpts conflict with the assessed claim segments; review the linked excerpts and stated limitations."
        : assessment === "mixed" ? "The assessed claim segments have mixed or incomplete evidence, including some support and conflict."
          : "Available evidence was insufficient to assess the claim reliably.";
    const result = {
      claim,
      assertions,
      assessment,
      confidence,
      confidenceMethod,
      summary,
      evidence,
      sources,
      uncertainty: [...new Set(uncertainty)],
      limitations: [...new Set(limitations)],
    };
    signal.throwIfAborted();
    await reportProgress({ phase: "persisting_verdict", completed: 3, total: 4 });
    await input.repository.updateState({
      workflowId: row.id,
      jobId: job.id,
      workerId,
      status: "completed_with_limitations",
      result,
    });
    await reportProgress({ phase: "completed", completed: 4, total: 4 });
    return { workflowId: row.id, assessment: result.assessment, confidence: result.confidence, sourceCount: sources.length };
    } catch (error) {
      const abortReason = signal.aborted ? signal.reason : null;
      const abortFailure = abortReason instanceof JobExecutionError ? abortReason.failure : null;
      const finalAttempt = job.retryCount >= job.maxRetries;
      if (abortReason && (abortFailure?.category !== "timeout" || !finalAttempt)) throw abortReason;
      if (finalAttempt) {
        await input.repository.updateState({
          workflowId: row.id,
          jobId: job.id,
          workerId,
          status: "failed",
          errorCode: "VERIFY_EXECUTION_FAILED",
        }).catch(() => false);
      }
      if (abortReason) throw abortReason;
      if (error instanceof JobExecutionError) throw error;
      throw new JobExecutionError({ category: "transient_provider", retryable: true });
    }
  };
}
