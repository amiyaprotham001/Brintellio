export type ResearchTaskStatus =
  | "submitted"
  | "queued"
  | "running"
  | "retrieving_sources"
  | "analyzing_evidence"
  | "preparing_report"
  | "completed"
  | "completed_with_limitations"
  | "failed"
  | "cancelled";

export type ResearchWorkflowStage =
  | "retrieving_sources"
  | "analyzing_evidence"
  | "preparing_report";

export const researchStatusLabels: Record<ResearchTaskStatus, string> = {
  submitted: "Submitted",
  queued: "Queued",
  running: "In progress",
  retrieving_sources: "Retrieving sources",
  analyzing_evidence: "Analyzing evidence",
  preparing_report: "Preparing report",
  completed: "Completed",
  completed_with_limitations: "Partial results",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const researchWorkflowStages: { id: ResearchWorkflowStage; label: string }[] = [
  { id: "retrieving_sources", label: "Retrieve sources" },
  { id: "analyzing_evidence", label: "Analyze evidence" },
  { id: "preparing_report", label: "Prepare report" },
];

const researchStatuses = new Set<string>(Object.keys(researchStatusLabels));
const legacyStatuses: Record<string, ResearchTaskStatus> = {
  searching: "retrieving_sources",
  analyzing: "analyzing_evidence",
  synthesizing: "preparing_report",
};

export function parseResearchTaskStatus(value: unknown): ResearchTaskStatus | null {
  if (typeof value !== "string") return null;
  const status = legacyStatuses[value] ?? value;
  return researchStatuses.has(status) ? status as ResearchTaskStatus : null;
}

export function researchStatusLabel(value: string) {
  const status = parseResearchTaskStatus(value);
  return status ? researchStatusLabels[status] : value.replaceAll("_", " ");
}

export function researchStatusVariant(value: string): "info" | "success" | "warning" | "destructive" | "outline" {
  const status = parseResearchTaskStatus(value);
  if (status === "completed") return "success";
  if (status === "completed_with_limitations") return "warning";
  if (status === "failed") return "destructive";
  if (status === "cancelled") return "outline";
  return "info";
}
