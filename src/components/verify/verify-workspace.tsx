"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, LoaderCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { createRequestId, fetchApi as fetch } from "@/lib/api/client";
import { formatDiscoverDate, isRecord, validDate } from "@/lib/discover/contracts";
import {
  parseVerificationHistory,
  parseVerificationTask,
  verificationTaskUrl,
  type VerificationAssessment,
  type VerificationEvidence,
  type VerificationHistoryItem,
  type VerificationTask,
} from "@/lib/verify/contracts";

const activeStatuses = new Set(["queued", "running"]);
const assessmentLabels: Record<VerificationAssessment, string> = {
  supported: "Evidence supports the claim",
  disputed: "Evidence disputes the claim",
  mixed: "Evidence is mixed",
  insufficient_information: "Insufficient information",
};

function unwrapResponse(value: unknown) {
  return isRecord(value) && isRecord(value.data) ? value.data : value;
}

function statusMessage(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again to access verification.";
  if (status === 403) return "You are not authorized to access this verification.";
  if (status === 404) return "The verification service or requested task is unavailable.";
  return "The verification service could not complete this request. Try again.";
}

function SourceReferences({ evidence, task }: { evidence: VerificationEvidence; task: VerificationTask }) {
  const sources = evidence.sourceIds.flatMap((id) => {
    const source = task.sources.find((item) => item.id === id);
    return source ? [source] : [];
  });
  if (!sources.length) return null;
  return <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs"><span className="font-medium text-muted-foreground">Sources:</span>{sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2 hover:text-primary">{source.title}</a>)}</p>;
}

function EvidenceGroup({ title, evidence, task }: { title: string; evidence: VerificationEvidence[]; task: VerificationTask }) {
  if (!evidence.length) return <section className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5"><h3 className="font-editorial text-lg">{title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">The service returned no items for this group. That does not establish that such evidence does not exist.</p></section>;
  return <section aria-label={title}><h3 className="mb-3 font-editorial text-xl">{title}</h3><ul className="space-y-3">{evidence.map((item, index) => <li key={`${index}-${item.statement}`} className="rounded-lg border border-border bg-card p-4 sm:p-5"><p className="whitespace-pre-wrap text-sm leading-relaxed sm:text-base">{item.statement}</p>{item.quality && <p className="mt-3 text-xs text-muted-foreground">Evidence quality reported by the service: <span className="font-medium text-foreground">{item.quality}</span></p>}<SourceReferences evidence={item} task={task} /></li>)}</ul></section>;
}

function VerificationResult({ task }: { task: VerificationTask }) {
  const supporting = task.evidence.filter((item) => item.kind === "supporting");
  const conflicting = task.evidence.filter((item) => item.kind === "conflicting");
  const insufficient = task.evidence.filter((item) => item.kind === "insufficient");
  const context = task.evidence.filter((item) => item.kind === "context");

  return <article aria-label={`Verification task ${task.id}`} className="mt-6 space-y-6 rounded-xl border border-border bg-background p-4 shadow-soft sm:p-6">
    <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Verification · {task.status.replaceAll("_", " ")}</p><h2 className="mt-2 break-words font-editorial text-xl leading-snug tracking-tight sm:text-2xl">{task.claim}</h2></div><BadgeCheck aria-hidden="true" className="hidden size-6 shrink-0 text-primary sm:block" /></header>

    {task.status === "failed" && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">{task.failure ?? "The verification service reported that this task failed."}</p>}
    {activeStatuses.has(task.status) && <p role="status" className="rounded-md border border-border px-3 py-3 text-sm text-muted-foreground">Verification is {task.status}. Results will appear only after the service returns them.</p>}
    {task.status === "cancelled" && <p role="status" className="rounded-md border border-border px-3 py-3 text-sm text-muted-foreground">This verification task was cancelled by the service.</p>}

    {(task.status === "completed" || task.status === "completed_with_limitations") && <>
      <section aria-label="Claim summary" className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5"><div className="flex flex-wrap items-center gap-2"><h3 className="font-editorial text-lg">Service-reported assessment</h3><span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium">{task.assessment ? assessmentLabels[task.assessment] : "Assessment not provided"}</span></div><p className="mt-2 text-xs leading-relaxed text-muted-foreground">This evidence review is not an absolute truth verdict. Check the source material and consider the stated uncertainty and limitations. The service provides no confidence score here, so none is inferred.</p>{task.summary && <><p className="mt-4 text-xs text-muted-foreground">Service-provided summary; AI-generation provenance was not returned.</p><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{task.summary}</p></>}</section>

      <div className="grid gap-5 xl:grid-cols-2"><EvidenceGroup title="Supporting evidence" evidence={supporting} task={task} /><EvidenceGroup title="Conflicting evidence" evidence={conflicting} task={task} /><EvidenceGroup title="Insufficient information" evidence={insufficient} task={task} />{context.length > 0 && <EvidenceGroup title="Context" evidence={context} task={task} />}</div>

      {task.sources.length > 0 && <section aria-labelledby="verification-sources-title"><h3 id="verification-sources-title" className="font-editorial text-xl">Source references</h3><ol className="mt-3 divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">{task.sources.map((source, index) => <li key={source.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-5"><div className="min-w-0"><p className="text-xs text-muted-foreground">[{index + 1}] {source.publisher ?? "Publisher not provided"}</p><a href={source.url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{source.title}</a><p className="mt-1 break-all text-xs text-muted-foreground">{source.url}</p>{source.quality && <p className="mt-2 text-xs text-muted-foreground">Source quality reported by the service: <span className="font-medium text-foreground">{source.quality}</span></p>}{source.qualityMethod && <p className="mt-1 text-xs text-muted-foreground">Quality method: {source.qualityMethod}</p>}</div><dl className="shrink-0 space-y-1 text-xs text-muted-foreground"><div><dt className="inline">{source.publishedAt ? "Published " : "Publication date "}</dt><dd className="inline">{source.publishedAt ? formatDiscoverDate(source.publishedAt) : "not provided"}</dd></div><div><dt className="inline">Retrieval date </dt><dd className="inline">{source.retrievedAt ? formatDiscoverDate(source.retrievedAt) : "not provided"}</dd></div></dl></li>)}</ol></section>}
      {task.unlinkedReferenceCount > 0 && <p role="note" className="text-xs text-muted-foreground">{task.unlinkedReferenceCount} source reference{task.unlinkedReferenceCount === 1 ? " was" : "s were"} omitted because the service did not return a matching source record.</p>}
      {task.sources.length === 0 && <p className="rounded-md border border-border px-4 py-3 text-sm text-muted-foreground">The service returned no valid source records. No source links are shown.</p>}
      <section aria-label="Uncertainty and limitations" className="rounded-xl border border-warning/20 bg-warning-soft p-4 sm:p-5"><h3 className="font-editorial text-lg">Uncertainty and limitations</h3>{task.uncertainty.length > 0 ? <div className="mt-3"><h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reported uncertainty</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">{task.uncertainty.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div> : <p className="mt-3 text-sm leading-relaxed text-muted-foreground">The service did not report specific uncertainty. This does not establish that uncertainty is absent.</p>}{task.limitations.length > 0 ? <div className="mt-3"><h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reported limitations</h4><ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">{task.limitations.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div> : <p className="mt-3 text-sm leading-relaxed text-muted-foreground">The service did not report specific limitations. Review the returned source coverage before relying on this assessment.</p>}</section>
      {!task.summary && task.evidence.length === 0 && <p className="rounded-md border border-border px-4 py-3 text-sm text-muted-foreground">The service returned no evidence details for this task. No verdict is inferred.</p>}
    </>}
  </article>;
}

export function VerifyWorkspace() {
  const [claim, setClaim] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [taskClaim, setTaskClaim] = useState("");
  const [task, setTask] = useState<VerificationTask | null>(null);
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskError, setTaskError] = useState("");
  const [taskRefresh, setTaskRefresh] = useState(0);
  const [history, setHistory] = useState<VerificationHistoryItem[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ready" | "unavailable" | "error">("loading");
  const [historyError, setHistoryError] = useState("");
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const submissionInFlight = useRef(false);
  const submissionRequest = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setHistoryStatus("loading");
    setHistoryError("");
    setHistory([]);
    setHistoryCursor(null);
    void fetch("/api/v1/verify", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseVerificationHistory(await response.json());
        if (!parsed) throw new Error("response");
        setHistory(parsed.items);
        setHistoryCursor(parsed.nextCursor);
        setHistoryStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        setHistoryStatus(reason === "404" ? "unavailable" : "error");
        setHistoryError(reason === "401" ? "Your session could not be verified. Sign in again to view verification history." : "Verification history could not be loaded.");
      });
    return () => controller.abort();
  }, [historyRefresh]);

  useEffect(() => {
    if (!selectedTaskId) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const controller = new AbortController();
    setTask(null);
    setTaskError("");
    setTaskLoading(true);

    async function loadTask() {
      try {
        const response = await fetch(verificationTaskUrl(selectedTaskId), { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const raw: unknown = await response.json();
        const data = unwrapResponse(raw);
        const responseData = isRecord(raw) && isRecord(raw.data) ? raw.data : isRecord(raw) ? raw : null;
        const withClaim = isRecord(data) && !data.claim && taskClaim && responseData ? { ...responseData, claim: taskClaim } : raw;
        const parsed = parseVerificationTask(withClaim);
        if (!parsed) throw new Error("response");
        if (!alive) return;
        setTask(parsed);
        setTaskLoading(false);
        if (activeStatuses.has(parsed.status)) timeout = setTimeout(() => void loadTask(), 5000);
      } catch (error) {
        if (!alive || controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        setTaskError(reason === "401" || reason === "403" || reason === "404" ? statusMessage(Number(reason)) : "The verification task returned an unreadable or unavailable response.");
        setTaskLoading(false);
      }
    }

    void loadTask();
    return () => {
      alive = false;
      controller.abort();
      if (timeout) clearTimeout(timeout);
    };
  }, [selectedTaskId, taskClaim, taskRefresh]);

  async function submitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInFlight.current) return;
    const normalizedClaim = claim.trim();
    setSubmissionError("");
    setFieldError("");
    if (normalizedClaim.length < 10 || normalizedClaim.length > 2000) {
      setFieldError("Enter a claim between 10 and 2,000 characters.");
      return;
    }
    submissionInFlight.current = true;
    setSubmitting(true);
    try {
      const pendingRequest = submissionRequest.current?.fingerprint === normalizedClaim
        ? submissionRequest.current
        : { fingerprint: normalizedClaim, key: createRequestId() };
      submissionRequest.current = pendingRequest;
      const response = await fetch("/api/v1/verify", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": pendingRequest.key },
        body: JSON.stringify({ claim: normalizedClaim }),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== 202) throw new Error("response");
      const raw: unknown = await response.json();
      const data = unwrapResponse(raw);
      if (!isRecord(data) || typeof data.taskId !== "string" || !data.taskId.trim()) throw new Error("response");
      if (submissionRequest.current?.key === pendingRequest.key) submissionRequest.current = null;
      setTaskClaim(normalizedClaim);
      setTask(null);
      setSelectedTaskId(data.taskId);
      setTaskRefresh((value) => value + 1);
      setClaim("");
      setHistoryRefresh((value) => value + 1);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setSubmissionError(reason === "404"
        ? "Verification is not connected yet. No verification task was created."
        : reason === "401"
          ? "Your session could not be verified. Sign in again before submitting a claim."
          : reason === "403"
            ? statusMessage(403)
            : "The verification service did not accept this claim. No result is shown.");
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  }

  async function loadMoreHistory() {
    if (!historyCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/v1/verify?cursor=${encodeURIComponent(historyCursor)}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      const parsed = parseVerificationHistory(await response.json());
      if (!parsed) throw new Error("response");
      setHistory((current) => [...current, ...parsed.items]);
      setHistoryCursor(parsed.nextCursor);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setHistoryError(reason === "unavailable" ? "The verification service does not provide history." : reason === "session" ? "Your session expired while loading verification history. Sign in and retry." : reason === "permission" ? "Your account is not permitted to load this verification history." : "More verification history could not be loaded. Use Refresh to try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Intelligence" title="Verify" description="Examine a claim against attributable evidence. Assessments are limited by returned sources and are never absolute truth verdicts." actions={<Button type="button" variant="outline" onClick={() => { setHistoryRefresh((value) => value + 1); if (selectedTaskId) setTaskRefresh((value) => value + 1); }} disabled={historyStatus === "loading"}><RefreshCw aria-hidden="true" />Refresh</Button>} />

    <aside className="mt-6 flex gap-3 rounded-lg border border-warning/20 bg-warning-soft p-4 text-sm leading-relaxed"><ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning-soft-foreground" /><p>Verification is an evidence review, not a guarantee of truth. Compare the cited source material, note disagreements, and consider what the service could not establish.</p></aside>

    <section aria-labelledby="verify-claim-title" className="mt-8"><div className="mb-4"><h2 id="verify-claim-title" className="font-editorial text-2xl tracking-tight">Check a claim</h2><p className="mt-1 text-sm text-muted-foreground">Submit one factual claim to the authenticated verification service.</p></div><form onSubmit={(event) => void submitVerification(event)} noValidate aria-label="Claim verification form" className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6"><div className="space-y-1.5"><label htmlFor="verify-claim" className="text-sm font-medium">Claim to verify</label><Textarea id="verify-claim" value={claim} onChange={(event) => { setClaim(event.target.value); setFieldError(""); }} minLength={10} maxLength={2000} aria-invalid={Boolean(fieldError) || undefined} aria-describedby={fieldError ? "verify-claim-help verify-claim-error" : "verify-claim-help"} placeholder="Enter one checkable factual statement, rather than a question or several claims." className="min-h-32 leading-relaxed" /><div id="verify-claim-help" className="flex flex-col gap-1 text-xs text-muted-foreground sm:flex-row sm:items-start sm:justify-between"><span>10–2,000 characters. The service may return supporting, conflicting, or insufficient evidence.</span><span className="shrink-0 tabular-nums">{claim.length}/2,000</span></div>{fieldError && <span id="verify-claim-error" role="alert" className="block text-sm text-destructive">{fieldError}</span>}</div>
      {submissionError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{submissionError}</p>}
      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs leading-relaxed text-muted-foreground">Submission sends only this claim. No sources or verdict are generated in the browser.</p><Button type="submit" disabled={submitting} className="shrink-0">{submitting && <LoaderCircle aria-hidden="true" className="animate-spin" />}{submitting ? "Submitting claim..." : "Submit for verification"}</Button></div>
    </form></section>

    {selectedTaskId && <section aria-labelledby="verification-result-title" className="mt-9 border-t border-border pt-7"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Service result</p><h2 id="verification-result-title" className="mt-1 font-editorial text-2xl tracking-tight">Verification review</h2></div><span className="text-xs text-muted-foreground">Task {selectedTaskId}</span></div>{taskLoading && !task && <p role="status" className="mt-5 rounded-lg border border-border px-4 py-8 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading verification result...</p>}{taskError && <div role="alert" className="mt-5 rounded-lg border border-border px-4 py-5 text-center"><p className="text-sm">{taskError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/verify/{"{taskId}"}</p><Button type="button" variant="outline" className="mt-3" onClick={() => setTaskRefresh((value) => value + 1)}>Retry result</Button></div>}{task && <VerificationResult task={task} />}</section>}

    <section aria-labelledby="verification-history-title" className="mt-10 border-t border-border pt-8"><div className="mb-4"><h2 id="verification-history-title" className="font-editorial text-2xl tracking-tight">Verification history</h2><p className="mt-1 text-sm text-muted-foreground">History appears only when the authorized verification service provides it.</p></div>{historyStatus === "loading" && <p role="status" className="rounded-md border border-border px-4 py-6 text-center text-sm text-muted-foreground">Loading verification history...</p>}{historyStatus === "unavailable" && <p className="rounded-md border border-border px-4 py-5 text-center text-sm text-muted-foreground">Verification history is not available from the service. Submitted tasks remain visible above during this visit.</p>}{historyStatus === "error" && <div role="alert" className="rounded-md border border-border px-4 py-5 text-center"><p className="text-sm">{historyError}</p><p className="mt-2 text-xs text-muted-foreground">Optional API: GET /api/v1/verify</p></div>}{historyError && historyStatus === "ready" && <p role="alert" className="mb-3 text-sm text-destructive">{historyError}</p>}{historyStatus === "ready" && history.length === 0 && <p className="rounded-md border border-border px-4 py-6 text-center text-sm text-muted-foreground">The service returned no verification history.</p>}{history.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">{history.map((item) => <li key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h3 className="break-words text-sm font-medium leading-relaxed">{item.claim}</h3><p className="mt-1 text-xs text-muted-foreground">{formatDiscoverDate(validDate(item.createdAt))} · {item.status.replaceAll("_", " ")}</p></div><Button type="button" variant="outline" size="sm" onClick={() => { setTaskClaim(item.claim); setSelectedTaskId(item.id); }}>View verification</Button></li>)}</ul>}{historyCursor && <div className="mt-4 text-center"><Button type="button" variant="outline" onClick={() => void loadMoreHistory()} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading history..." : "Load more history"}</Button></div>}</section>
  </div>;
}
