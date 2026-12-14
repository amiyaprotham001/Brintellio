import { isRecord, optionalText, safeHttpUrl, validDate } from "@/lib/discover/contracts";

export type ResearchSource = {
  id: string;
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
};

export type ReportConfidence = { level: string; explanation: string | null };
export type ReportConflict = { statement: string; sourceIds: string[] };
export type ReportFinding = {
  title: string;
  finding: string;
  evidence: string | null;
  evidenceStatus: string | null;
  interpretation: string | null;
  uncertainty: string[];
  confidence: ReportConfidence | null;
  conflictingEvidence: ReportConflict[];
  sourceIds: string[];
};
export type ReportEvidence = {
  statement: string;
  kind: "supporting" | "conflicting" | "context" | "unclassified";
  interpretation: string | null;
  sourceIds: string[];
};
export type ReportSection = { title: string; content: string; sourceIds: string[] };
export type ReportExport = { format: "pdf" | "markdown" | "docx"; label: string; url: string };
export type ResearchReport = {
  question: string | null;
  executiveSummary: string | null;
  mainFindings: ReportFinding[];
  sections: ReportSection[];
  evidence: ReportEvidence[];
  sources: ResearchSource[];
  limitations: string[];
  exports: ReportExport[];
  unlinkedReferenceCount: number;
};

function textList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

function sourceIdList(value: unknown, sourceIds: Set<string>, onUnlinked: () => void) {
  if (!Array.isArray(value)) { if (value != null) onUnlinked(); return []; }
  const ids = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) { onUnlinked(); continue; }
    const id = item;
    if (sourceIds.has(id)) ids.add(id);
    else onUnlinked();
  }
  return [...ids];
}

export function parseResearchSources(value: unknown): ResearchSource[] {
  if (!Array.isArray(value)) return [];
  const sources: ResearchSource[] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim()) continue;
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.title !== "string" || !item.title.trim()) continue;
    const id = item.id;
    const url = typeof item.url === "string" && /^https:\/\//i.test(item.url) && !/[\s\\\u0000-\u001f\u007f]/.test(item.url) && safeHttpUrl(item.url) ? item.url : null;
    if (!url || duplicates.has(id)) continue;
    sources.push({
      id,
      title: item.title.trim(),
      url,
      publisher: optionalText(item.publisher),
      publishedAt: validDate(item.publishedAt),
      retrievedAt: validDate(item.retrievedAt),
    });
  }
  return sources;
}

function parseReportExport(value: unknown): ReportExport | null {
  if (!isRecord(value) || (value.format !== "pdf" && value.format !== "markdown" && value.format !== "docx")) return null;
  let url = safeHttpUrl(value.url);
  if (!url && typeof value.url === "string" && value.url.startsWith("/api/v1/research/") && !value.url.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value.url)) {
    try {
      const parsed = new URL(value.url, "https://research.invalid");
      const safeSegments = parsed.pathname.split("/").every((segment) => {
        let current = segment;
        for (let index = 0; index < 4; index += 1) {
          const decoded = decodeURIComponent(current);
          if (decoded === "." || decoded === ".." || /[\\/\u0000-\u001f\u007f]/.test(decoded)) return false;
          if (decoded === current) return true;
          current = decoded;
        }
        return false;
      });
      if (parsed.origin === "https://research.invalid" && parsed.pathname.startsWith("/api/v1/research/") && safeSegments) url = value.url;
    } catch { /* Invalid percent encoding is not a usable export path. */ }
  }
  if (!url) return null;
  const format = value.format;
  return { format, label: optionalText(value.label) ?? format.toUpperCase(), url };
}

export function parseResearchReport(value: unknown, taskData?: Record<string, unknown>): ResearchReport | null {
  if (!isRecord(value)) return null;
  const sources = parseResearchSources(Array.isArray(value.sources) ? value.sources : taskData?.sources);
  const sourceIds = new Set(sources.map((source) => source.id));
  let unlinkedReferenceCount = 0;
  const resolveIds = (ids: unknown) => sourceIdList(ids, sourceIds, () => { unlinkedReferenceCount += 1; });

  const rawFindings = Array.isArray(value.mainFindings) ? value.mainFindings : Array.isArray(value.claims) ? value.claims : [];
  const mainFindings = rawFindings.flatMap((item): ReportFinding[] => {
    if (!isRecord(item)) return [];
    const finding = typeof item.finding === "string" ? item.finding : typeof item.text === "string" ? item.text : null;
    if (!finding?.trim()) return [];
    const confidence = isRecord(item.confidence) && typeof item.confidence.level === "string"
      ? { level: item.confidence.level, explanation: optionalText(item.confidence.explanation) }
      : null;
    const conflictingEvidence = (Array.isArray(item.conflictingEvidence) ? item.conflictingEvidence : []).flatMap((conflict): ReportConflict[] => {
      if (!isRecord(conflict) || typeof conflict.statement !== "string" || !conflict.statement.trim()) return [];
      return [{ statement: conflict.statement, sourceIds: resolveIds(conflict.sourceIds) }];
    });
    return [{
      title: optionalText(item.title) ?? "Finding",
      finding,
      evidence: optionalText(item.evidence),
      evidenceStatus: optionalText(item.evidenceStatus),
      interpretation: optionalText(item.interpretation),
      uncertainty: textList(item.uncertainty),
      confidence,
      conflictingEvidence,
      sourceIds: resolveIds(item.sourceIds),
    }];
  });

  const sections = (Array.isArray(value.sections) ? value.sections : []).flatMap((item): ReportSection[] => {
    if (!isRecord(item) || typeof item.title !== "string" || !item.title.trim() || typeof item.content !== "string" || !item.content.trim()) return [];
    return [{ title: item.title, content: item.content, sourceIds: resolveIds(item.sourceIds) }];
  });

  const evidence = (Array.isArray(value.evidence) ? value.evidence : []).flatMap((item): ReportEvidence[] => {
    if (!isRecord(item) || typeof item.statement !== "string" || !item.statement.trim()) return [];
    const kind = item.kind === "supporting" || item.kind === "conflicting" || item.kind === "context" ? item.kind : "unclassified";
    return [{ statement: item.statement, kind, interpretation: optionalText(item.interpretation), sourceIds: resolveIds(item.sourceIds) }];
  });

  const exports = (Array.isArray(value.exports) ? value.exports : []).map(parseReportExport).filter((item): item is ReportExport => item !== null);
  return {
    question: optionalText(value.question) ?? optionalText(taskData?.question),
    executiveSummary: optionalText(value.executiveSummary) ?? optionalText(value.summary),
    mainFindings,
    sections,
    evidence,
    sources,
    limitations: textList(value.limitations),
    exports,
    unlinkedReferenceCount,
  };
}
