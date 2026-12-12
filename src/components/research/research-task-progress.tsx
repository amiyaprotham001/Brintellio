"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { createRequestId, fetchApi as fetch } from "@/lib/api/client";
import { isRecord, optionalText } from "@/lib/discover/contracts";
import { parseResearchReport, parseResearchSources, type ResearchReport, type ResearchSource } from "@/lib/research/report-contract";
import { parseResearchTaskStatus, researchStatusLabels, researchStatusVariant, researchWorkflowStages, type ResearchTaskStatus, type ResearchWorkflowStage } from "@/lib/research/lifecycle";
import { ResearchReportView } from "./research-report";

type TaskProgress = { stage?: ResearchWorkflowStage; percent?: number };
type ResearchTaskDetail = {
  id: string;
  status: ResearchTaskStatus;
  question?: string;
  progress?: TaskProgress;
  failureMessage?: string;
  report?: ResearchReport;
  sources: ResearchSource[];
  actions?: { retry: boolean; cancel: boolean };
};

const activeStatuses = new Set<ResearchTaskStatus>(["submitted", "queued", "running", "retrieving_sources", "analyzing_evidence", "preparing_report"]);

function parseStatus(value: unknown): ResearchTaskStatus | null {
  return parseResearchTaskStatus(value);
}

export function isResearchTaskActive(status: string) {
  const parsed = parseStatus(status);
  return parsed !== null && activeStatuses.has(parsed);
}

function parseTaskDetail(value: unknown, expectedId: string): ResearchTaskDetail | null {
  if (!isRecord(value)) return null;
  const data = isRecord(value.data) ? value.data : value;
  if (typeof data.id !== "string" && typeof data.taskId !== "string") return null;
  const id = typeof data.id === "string" ? data.id : data.taskId as string;
  const status = parseStatus(data.status);
  if (id !== expectedId || !status) return null;

  let progress: TaskProgress | undefined;
  if (isRecord(data.progress)) {
    const stageStatus = parseStatus(data.progress.stage);
    const stage = stageStatus === "retrieving_sources" || stageStatus === "analyzing_evidence" || stageStatus === "preparing_report" ? stageStatus : undefined;
    const percent = data.progress.percent;
    progress = {
      ...(stage ? { stage } : {}),
      ...(typeof percent === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? { percent } : {}),
    };
    if (!progress.stage && progress.percent === undefined) progress = undefined;
  }

  const actions = isRecord(data.actions) ? data.actions : null;
  const report = parseResearchReport(data.report, data);

  return {
    id,
    status,
    ...(optionalText(data.question) ? { question: optionalText(data.question) as string } : {}),
    ...(progress ? { progress } : {}),
    ...(status === "failed" ? { failureMessage: "The research service reported a failure. Sensitive diagnostic details are not available here." } : {}),
    ...(report ? { report } : {}),
    sources: report?.sources ?? parseResearchSources(data.sources),
    ...(actions ? { actions: { retry: actions.retry === true, cancel: actions.cancel === true } } : {}),
  };
}

function taskErrorMessage(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "Task status is not connected yet. The accepted task remains in your session and can be checked again later.";
  if (reason === "session") return "Your session could not be verified. Sign in again to view this task.";
  if (reason === "permission") return "The research service denied access to this task. Its current state is not available.";
  if (reason === "response") return "The research service returned an unreadable task status.";
  return "The latest task status could not be loaded. The last service-reported status is still shown.";
}

type ResearchTaskProgressProps = { taskId: string; initialQuestion?: string; onFollowUp: () => void };

export function ResearchTaskProgress({ taskId, initialQuestion, onFollowUp }: ResearchTaskProgressProps) {
  const [task, setTask] = useState<ResearchTaskDetail | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState<"retry" | "cancel" | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const retryRequestKey = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const poll = async () => {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/v1/research/${encodeURIComponent(taskId)}`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        const detail = parseTaskDetail(await response.json(), taskId);
        if (!detail) throw new Error("response");
        if (stopped) return;
        setTask(detail);
        setLoadError("");
        setLoading(false);
        if (activeStatuses.has(detail.status)) timer = setTimeout(() => void poll(), 5000);
      } catch (error) {
        if (stopped || controller?.signal.aborted) return;
        setLoadError(taskErrorMessage(error));
        setLoading(false);
        const reason = error instanceof Error ? error.message : "request";
        if (reason !== "unavailable" && reason !== "session" && reason !== "permission" && reason !== "response") {
          timer = setTimeout(() => void poll(), 10000);
        }
      }
    };

    setLoading(true);
    void poll();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [taskId, refreshToken]);

  async function runAction(action: "retry" | "cancel") {
    if (!task) return;
    const idempotencyKey = action === "retry" ? (retryRequestKey.current ??= createRequestId()) : null;
    setActionBusy(action);
    setActionError("");
    try {
      const response = await fetch(`/api/v1/research/${encodeURIComponent(taskId)}/${action}`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
        body: JSON.stringify(action === "cancel" ? { reason: "user_requested" } : {}),
      });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      if (response.status !== 200 && response.status !== 202) throw new Error("response");
      const detail = parseTaskDetail(await response.json(), taskId);
      if (!detail) throw new Error("response");
      if (action === "retry") retryRequestKey.current = null;
      setTask(detail);
      setRefreshToken((value) => value + 1);
    } catch (error) {
      setActionError(taskErrorMessage(error));
    } finally {
      setActionBusy(null);
    }
  }

  function refreshStatus() {
    setLoadError("");
    setRefreshToken((value) => value + 1);
  }

  const status = task ? researchStatusLabels[task.status] : loading ? "Loading task status" : "Status unavailable";
  const currentStage = task?.progress?.stage ?? (task?.status === "retrieving_sources" || task?.status === "analyzing_evidence" || task?.status === "preparing_report" ? task.status : null);
  const taskQuestion = task?.question ?? initialQuestion;
  const reportComplete = task?.status === "completed" || task?.status === "completed_with_limitations";

  return (
    <article id={`research-task-${taskId}`} aria-label={`Research task ${taskId}`} className="scroll-mt-8 overflow-hidden rounded-lg border border-border bg-card">
      <header className="border-b border-border bg-muted/20 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Research task · {taskId}</p>
            {taskQuestion && <h3 className="mt-2 break-words font-editorial text-lg leading-snug sm:text-xl">{taskQuestion}</h3>}
            <p className={`${taskQuestion ? "mt-2" : "mt-1"} text-sm font-medium`} aria-live="polite">{status}</p>
          </div>
          {task && <Badge variant={researchStatusVariant(task.status)} aria-label={`Research status: ${status}`}>{status}</Badge>}
        </div>
      </header>

      <div className="p-4 sm:p-5">
        {loading && !task && <div aria-hidden="true" className="mb-5 space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">{researchWorkflowStages.map((stage) => <div key={stage.id} className="rounded-md border border-border p-3"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-2 h-3 w-full" /></div>)}</div>
          <div className="rounded-md border border-border bg-background p-4"><Skeleton className="h-5 w-1/3" /><Skeleton className="mt-4 h-3 w-full" /><Skeleton className="mt-2 h-3 w-5/6" /></div>
        </div>}
        {activeStatuses.has(task?.status ?? "failed") && <section aria-label="Research workflow stages" className="mb-5 rounded-lg border border-border bg-background p-3 sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h4 className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Research workflow</h4>
            <p className="text-xs text-muted-foreground">The highlighted stage is reported by the service.</p>
          </div>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            {researchWorkflowStages.map((stage, index) => {
              const isCurrent = currentStage === stage.id;
              return <li key={stage.id} aria-current={isCurrent ? "step" : undefined} className={`flex min-w-0 items-start gap-2.5 rounded-md border p-3 ${isCurrent ? "border-primary/40 bg-primary/5" : "border-border"}`}>
                <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${isCurrent ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{index + 1}</span>
                <span className="min-w-0"><span className="block text-sm font-medium">{stage.label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{isCurrent ? "Current service-reported stage" : "Stage not reported as current"}</span></span>
              </li>;
            })}
          </ol>
          {!currentStage && <p className="mt-3 text-xs text-muted-foreground">The service has not reported a specific processing stage.</p>}
        </section>}

      {task?.progress?.percent !== undefined && <div className="mb-5">
        <div className="mb-1.5 flex justify-between text-xs text-muted-foreground"><span>Progress reported by the service</span><span>{task.progress.percent}%</span></div>
        <div role="progressbar" aria-label="Service-reported research progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.progress.percent} className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-[width] duration-500" style={{ width: `${task.progress.percent}%` }} />
        </div>
      </div>}

      {task?.status === "failed" && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm text-destructive">{task.failureMessage || "The research service reported a failure but did not provide an explanation."}</p>}
      {task?.status === "cancelled" && <p role="status" className="rounded-md border border-border bg-muted/30 px-3 py-3 text-sm text-muted-foreground">The research service reports that this task was cancelled. No completed report is implied.</p>}
      {reportComplete && task.report && <ResearchReportView report={{ ...task.report, question: task.report.question ?? task.question ?? initialQuestion ?? null }} reportId={taskId} partial={task.status === "completed_with_limitations"} onFollowUp={onFollowUp} />}
      {reportComplete && !task.report && <p className="rounded-md border border-border bg-muted/30 px-3 py-3 text-sm text-muted-foreground">The research service marked this task {task.status === "completed_with_limitations" ? "partially complete" : "complete"} but did not return a report.</p>}

      {task && task.sources.length > 0 && !(reportComplete && task.report) && <section aria-labelledby={`research-task-sources-${taskId}`} className="mt-5 rounded-lg border border-border bg-background p-4">
        <h4 id={`research-task-sources-${taskId}`} className="text-sm font-semibold">Sources returned by the service</h4>
        <p className="mt-1 text-xs text-muted-foreground">These source records may change as research continues.</p>
        <ol className="mt-2 divide-y divide-border">
          {task.sources.map((source, index) => <li key={source.id} className="flex min-w-0 flex-col gap-1 py-3 first:pt-2 last:pb-0 sm:flex-row sm:items-baseline sm:gap-3"><span className="shrink-0 text-xs text-muted-foreground">[{index + 1}]</span><a href={source.url} target="_blank" rel="noreferrer" className="min-w-0 break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{source.title}</a>{source.publisher && <span className="break-words text-xs text-muted-foreground">{source.publisher}</span>}</li>)}
        </ol>
      </section>}

      {loading && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Loading status from the research service...</p>}
      {loadError && <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p role="alert" className="text-sm text-destructive">{loadError}</p><Button type="button" variant="outline" size="sm" onClick={refreshStatus}><RefreshCw aria-hidden="true" />Refresh status</Button></div>}
      {task && activeStatuses.has(task.status) && !loadError && <p className="mt-3 text-xs text-muted-foreground">Status is refreshed from the service every 5 seconds. No progress is estimated between updates.</p>}
      {actionError && <p role="alert" className="mt-3 text-sm text-destructive">{actionError}</p>}

      {(task?.actions?.retry || task?.actions?.cancel) && <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
        {task.actions.retry && <Button type="button" variant="outline" size="sm" disabled={actionBusy !== null} onClick={() => void runAction("retry")}>{actionBusy === "retry" && <LoaderCircle aria-hidden="true" className="animate-spin" />}Retry research</Button>}
        {task.actions.cancel && <Button type="button" variant="outline" size="sm" disabled={actionBusy !== null} onClick={() => void runAction("cancel")}>{actionBusy === "cancel" && <LoaderCircle aria-hidden="true" className="animate-spin" />}Cancel research</Button>}
      </div>}
      </div>
    </article>
  );
}
