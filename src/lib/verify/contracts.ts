import { isRecord, optionalText, safeHttpUrl, validDate } from "@/lib/discover/contracts";

export type VerificationStatus = "queued" | "running" | "completed" | "completed_with_limitations" | "failed" | "cancelled";
export type VerificationAssessment = "supported" | "disputed" | "mixed" | "insufficient_information";
export type VerificationEvidenceKind = "supporting" | "conflicting" | "insufficient" | "context";
export type VerificationConfidence = "moderate" | "low" | "not_assessed";

export type VerificationSource = {
  id: string;
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
  quality: string | null;
  qualityMethod: string | null;
};

export type VerificationEvidence = {
  statement: string;
  kind: VerificationEvidenceKind;
  quality: string | null;
  sourceIds: string[];
  unresolvedReferenceCount: number;
  referencesIncomplete: boolean;
};

export type VerificationTask = {
  id: string;
  claim: string;
  status: VerificationStatus;
  assessment: VerificationAssessment | null;
  confidence: VerificationConfidence | null;
  confidenceMethod: string | null;
  summary: string | null;
  evidence: VerificationEvidence[];
  sources: VerificationSource[];
  uncertainty: string[];
  limitations: string[];
  failure: string | null;
  unlinkedReferenceCount: number;
  evidenceIncomplete: boolean;
  sourcesIncomplete: boolean;
};

export type VerificationHistoryItem = {
  id: string;
  claim: string;
  status: VerificationStatus;
  createdAt: string;
};

const verificationStatuses = new Set<VerificationStatus>([
  "queued", "running", "completed", "completed_with_limitations", "failed", "cancelled",
]);
const verificationAssessments = new Set<VerificationAssessment>([
  "supported", "disputed", "mixed", "insufficient_information",
]);
const verificationConfidences = new Set<VerificationConfidence>(["moderate", "low", "not_assessed"]);
const evidenceKinds = new Set<VerificationEvidenceKind>([
  "supporting", "conflicting", "insufficient", "context",
]);

export function isVerificationTaskId(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 200 || !value.trim() || value !== value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function unwrapData(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  return isRecord(value.data) ? value.data : value;
}

function parseSources(value: unknown) {
  if (!Array.isArray(value)) return { sources: [], incomplete: true };
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of value) {
    if (isRecord(item) && typeof item.id === "string" && item.id.trim()) {
      if (seen.has(item.id)) duplicates.add(item.id);
      seen.add(item.id);
    }
  }
  const sources = value.flatMap((item): VerificationSource[] => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.title !== "string" || !item.title.trim()) return [];
    if (typeof item.url !== "string" || !/^https:\/\//i.test(item.url) || /[\s\\\u0000-\u001f\u007f]/.test(item.url) || !safeHttpUrl(item.url) || duplicates.has(item.id)) return [];
    return [{
      id: item.id,
      title: item.title.trim(),
      url: item.url,
      publisher: optionalText(item.publisher),
      publishedAt: validDate(item.publishedAt),
      retrievedAt: validDate(item.retrievedAt),
      quality: optionalText(item.quality),
      qualityMethod: optionalText(item.qualityMethod),
    }];
  });
  return { sources, incomplete: sources.length !== value.length };
}

function textList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map((item) => item.trim()) : [];
}

export function parseVerificationTask(value: unknown): VerificationTask | null {
  const data = unwrapData(value);
  if (!data || !isVerificationTaskId(data.id) || typeof data.status !== "string" || !verificationStatuses.has(data.status as VerificationStatus)) return null;
  const result = isRecord(data.result) ? data.result : data;
  const claim = optionalText(result.claim) ?? optionalText(data.claim);
  if (!claim) return null;

  const parsedSources = parseSources(result.sources ?? data.sources);
  const sources = parsedSources.sources;
  const sourceIds = new Set(sources.map((source) => source.id));
  let unlinkedReferenceCount = 0;
  const rawEvidence = result.evidence;
  const evidence = (Array.isArray(rawEvidence) ? rawEvidence : []).flatMap((item): VerificationEvidence[] => {
    if (!isRecord(item) || typeof item.statement !== "string" || !item.statement.trim()) return [];
    const kind = typeof item.kind === "string" && evidenceKinds.has(item.kind as VerificationEvidenceKind)
      ? item.kind as VerificationEvidenceKind
      : null;
    if (!kind) return [];
    const resolved = new Set<string>();
    let unresolvedReferenceCount = 0;
    let referencesIncomplete = item.sourceIds !== undefined && !Array.isArray(item.sourceIds);
    if (Array.isArray(item.sourceIds)) {
      for (const id of item.sourceIds) {
        if (typeof id !== "string" || !id.trim()) { referencesIncomplete = true; continue; }
        if (sourceIds.has(id)) resolved.add(id);
        else { unresolvedReferenceCount += 1; unlinkedReferenceCount += 1; }
      }
    }
    return [{ statement: item.statement.trim(), kind, quality: optionalText(item.quality), sourceIds: [...resolved], unresolvedReferenceCount, referencesIncomplete }];
  });
  const assessment = typeof result.assessment === "string" && verificationAssessments.has(result.assessment as VerificationAssessment)
    ? result.assessment as VerificationAssessment
    : null;
  const confidence = typeof result.confidence === "string" && verificationConfidences.has(result.confidence as VerificationConfidence)
    ? result.confidence as VerificationConfidence
    : null;
  const failure = data.status === "failed" ? "The verification service reported that this task failed." : null;

  return {
    id: data.id,
    claim,
    status: data.status as VerificationStatus,
    assessment,
    confidence,
    confidenceMethod: optionalText(result.confidenceMethod),
    summary: optionalText(result.summary),
    evidence,
    sources,
    uncertainty: textList(result.uncertainty),
    limitations: textList(result.limitations),
    failure,
    unlinkedReferenceCount,
    evidenceIncomplete: !Array.isArray(rawEvidence) || evidence.length !== rawEvidence.length,
    sourcesIncomplete: parsedSources.incomplete,
  };
}

export function parseVerificationHistory(value: unknown): { items: VerificationHistoryItem[]; nextCursor: string | null; incomplete: boolean } | null {
  const data = unwrapData(value);
  if (!data || !Array.isArray(data.items) || !isRecord(value) || !isRecord(value.page)) return null;
  const items = data.items.flatMap((item): VerificationHistoryItem[] => {
    if (!isRecord(item) || !isVerificationTaskId(item.id) || typeof item.claim !== "string" || !item.claim.trim() || typeof item.status !== "string" || !verificationStatuses.has(item.status as VerificationStatus)) return [];
    const createdAt = validDate(item.createdAt);
    return createdAt ? [{ id: item.id, claim: item.claim.trim(), status: item.status as VerificationStatus, createdAt }] : [];
  });
  const nextCursor = value.page.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") return null;
  return { items, nextCursor: nextCursor as string | null, incomplete: items.length !== data.items.length };
}

export function verificationTaskUrl(taskId: string) {
  return `/api/v1/verify/${encodeURIComponent(taskId)}`;
}
