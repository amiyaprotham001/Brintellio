"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Microscope, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { createRequestId, fetchApi as fetch } from "@/lib/api/client";
import { formatDiscoverDate, isRecord, validDate } from "@/lib/discover/contracts";
import { calendarDateRangeError, researchSubmissionSchema, type ResearchSubmissionValues } from "@/lib/research/schemas";
import { researchStatusLabel, researchStatusVariant } from "@/lib/research/lifecycle";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";
import { isResearchTaskActive, researchTaskElementId, ResearchTaskProgress } from "./research-task-progress";

type ResearchTask = {
  id: string;
  question: string;
  status: string;
  createdAt: string;
  projectName: string | null;
};

type HistoryResponse = { items: ResearchTask[]; nextCursor: string | null; incomplete: boolean };
type HistoryFilters = { query: string; status: string; from: string; to: string };

const emptySubmission: ResearchSubmissionValues = { question: "", topic: "", since: "", until: "", resourceTypes: [], depth: "standard" };
const emptyHistoryFilters: HistoryFilters = { query: "", status: "all", from: "", to: "" };
const trackedTasksStorageKey = "brintellio.research.tracked-task-ids";

function readTrackedTaskIds() {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(trackedTasksStorageKey) ?? "[]");
    return Array.isArray(value) ? [...new Set(value.filter(isNavigableResearchTaskId))].slice(0, 20) : [];
  } catch {
    return [];
  }
}

function parseHistoryResponse(value: unknown): HistoryResponse | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page)) return null;
  const items: ResearchTask[] = [];
  const seen = new Set<string>();
  let incomplete = false;
  for (const item of value.data) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.question !== "string" || typeof item.status !== "string") return null;
    const createdAt = validDate(item.createdAt);
    if (!createdAt) return null;
    if (!isNavigableResearchTaskId(item.id)) { incomplete = true; continue; }
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    items.push({
      id: item.id,
      question: item.question,
      status: item.status,
      createdAt,
      projectName: typeof item.projectName === "string" && item.projectName.trim() ? item.projectName.trim() : null,
    });
  }
  const nextCursor = value.page.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") return null;
  return { items, nextCursor: nextCursor as string | null, incomplete };
}

function historyUrl(filters: HistoryFilters, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/research?${params.toString()}`;
}

function historyErrorMessage(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "Research history is not connected yet.";
  if (reason === "session") return "Your session could not be verified. Sign in again to view research history.";
  if (reason === "permission") return "Your account is not permitted to view this research history.";
  if (reason === "response") return "Research history returned an unreadable response.";
  return "Research history could not be loaded. Try again.";
}

export function ResearchDashboard({ initialTaskId, submissionAvailable = false }: { initialTaskId?: string; submissionAvailable?: boolean } = {}) {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const urlTaskId = searchParams.get("taskId");
  const selectedTaskId = isNavigableResearchTaskId(urlTaskId) ? urlTaskId : null;
  const statusFilter = searchParams.get("status");
  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  const urlDateError = calendarDateRangeError(rawFrom, rawTo);
  const urlFilters: HistoryFilters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    status: statusFilter && ["submitted", "queued", "running", "retrieving_sources", "analyzing_evidence", "preparing_report", "searching", "analyzing", "synthesizing", "completed", "completed_with_limitations", "failed", "cancelled"].includes(statusFilter) ? statusFilter : "all",
    from: urlDateError ? "" : rawFrom,
    to: urlDateError ? "" : rawTo,
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [submission, setSubmission] = useState<ResearchSubmissionValues>(emptySubmission);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [acceptedTask, setAcceptedTask] = useState<{ id: string; status: string; question: string } | null>(null);
  const [trackedTaskIds, setTrackedTaskIds] = useState<string[]>([]);
  const [trackedTasksReady, setTrackedTasksReady] = useState(false);
  const questionInputRef = useRef<HTMLTextAreaElement>(null);
  const focusTaskId = useRef<string | null>(null);
  const submissionInFlight = useRef(false);
  const submissionRequest = useRef<{ fingerprint: string; key: string } | null>(null);

  const [filters, setFilters] = useState<HistoryFilters>(emptyHistoryFilters);
  const [filterError, setFilterError] = useState("");
  const [history, setHistory] = useState<ResearchTask[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ready" | "error">("loading");
  const [historyError, setHistoryError] = useState("");
  const [historyIncomplete, setHistoryIncomplete] = useState(false);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const loadedHistory = useRef<{ key: string; page: number } | null>(null);

  useEffect(() => {
    const storedTaskIds = readTrackedTaskIds();
    setTrackedTaskIds(isNavigableResearchTaskId(initialTaskId) ? [initialTaskId, ...storedTaskIds.filter((id) => id !== initialTaskId)].slice(0, 20) : storedTaskIds);
    setTrackedTasksReady(true);
  }, [initialTaskId]);

  useEffect(() => {
    if (!trackedTasksReady) return;
    try {
      window.sessionStorage.setItem(trackedTasksStorageKey, JSON.stringify(trackedTaskIds.slice(0, 20)));
    } catch {
      // Tracking remains available for this page session if browser storage is disabled.
    }
  }, [trackedTaskIds, trackedTasksReady]);

  useEffect(() => {
    const activeIds = history.filter((item) => isResearchTaskActive(item.status)).map((item) => item.id);
    if (activeIds.length) setTrackedTaskIds((current) => [...new Set([...activeIds, ...current])].slice(0, 20));
  }, [history]);

  useEffect(() => {
    if (ready) {
      setFilters(JSON.parse(urlFilterKey) as HistoryFilters);
      setFilterError(urlDateError?.message ?? "");
    }
  }, [ready, urlFilterKey, urlDateError?.message]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as HistoryFilters;
    const controller = new AbortController();
    const continuing = loadedHistory.current?.key === urlFilterKey && urlPage.page > loadedHistory.current.page;
    if (!continuing) {
      loadedHistory.current = null;
      setHistory([]);
      setNextCursor(null);
      setHistoryIncomplete(false);
      setHistoryError("");
      setHistoryStatus("loading");
      setLoadingMore(false);
    } else {
      setMoreError("");
      setLoadingMore(true);
    }
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const response = await fetch(historyUrl(activeFilters, cursor), { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      const result = parseHistoryResponse(await response.json());
      if (!result) throw new Error("response");
      return result;
    }, (current, incoming) => ({ items: [...current.items, ...incoming.items.filter((item) => !current.items.some((existing) => existing.id === item.id))], nextCursor: incoming.nextCursor, incomplete: current.incomplete || incoming.incomplete }))
      .then(({ result, loadedPages, cursorLoop }) => {
        if (controller.signal.aborted) return;
        loadedHistory.current = { key: urlFilterKey, page: loadedPages };
        setHistory(result.items);
        setNextCursor(cursorLoop ? null : result.nextCursor);
        setHistoryIncomplete(result.incomplete);
        setHistoryStatus("ready");
        setLoadingMore(false);
        setMoreError(cursorLoop ? "Research history returned a repeated pagination cursor. Refresh history to try again." : "");
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(window.location.search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (continuing) {
          setMoreError(`The next page could not be loaded. ${historyErrorMessage(cause)}`);
          setHistoryStatus("ready");
        } else {
          setHistoryError(historyErrorMessage(cause));
          setHistoryStatus("error");
        }
        setLoadingMore(false);
      });
    return () => controller.abort();
  }, [ready, urlFilterKey, urlPage.page, historyRefresh, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  useEffect(() => {
    if (!selectedTaskId || focusTaskId.current !== selectedTaskId) return;
    document.getElementById(researchTaskElementId(selectedTaskId))?.focus();
    focusTaskId.current = null;
  }, [selectedTaskId]);

  function changeResourceType(resourceType: "web" | "academic", checked: boolean) {
    updateSubmission((current) => ({
      ...current,
      resourceTypes: checked
        ? [...new Set([...current.resourceTypes, resourceType])]
        : current.resourceTypes.filter((item) => item !== resourceType),
    }));
  }

  function updateSubmission(update: (current: ResearchSubmissionValues) => ResearchSubmissionValues) {
    setSubmission(update);
    setFieldErrors({});
  }

  async function submitResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submissionAvailable || submissionInFlight.current) return;
    setAcceptedTask(null);
    setSubmissionError("");
    const parsed = researchSubmissionSchema.safeParse(submission);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = String(issue.path[0] ?? "question");
        errors[path] ??= issue.message;
      }
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    const selectionAtSubmission = new URLSearchParams(window.location.search).get("taskId");
    submissionInFlight.current = true;
    questionInputRef.current?.focus();
    setSubmitting(true);
    try {
      const values = parsed.data;
      const scope = {
        ...(values.topic ? { topic: values.topic } : {}),
        ...(values.resourceTypes.length ? { resourceTypes: values.resourceTypes } : {}),
        ...(values.since ? { since: values.since } : {}),
        ...(values.until ? { until: values.until } : {}),
      };
      const body = { question: values.question, ...(Object.keys(scope).length ? { scope } : {}), depth: values.depth };
      const fingerprint = JSON.stringify(body);
      const pendingRequest = submissionRequest.current?.fingerprint === fingerprint
        ? submissionRequest.current
        : { fingerprint, key: createRequestId() };
      submissionRequest.current = pendingRequest;
      const response = await fetch("/api/v1/research", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": pendingRequest.key },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      if (response.status !== 202) throw new Error("response");
      const result: unknown = await response.json();
      const data = isRecord(result) && isRecord(result.data) ? result.data : result;
      if (!isRecord(data) || !isNavigableResearchTaskId(data.taskId) || data.status !== "queued") throw new Error("response");
      const taskId = data.taskId;
      if (submissionRequest.current?.key === pendingRequest.key) submissionRequest.current = null;
      setAcceptedTask({ id: taskId, status: data.status, question: values.question });
      setTrackedTaskIds((current) => [taskId, ...current.filter((id) => id !== taskId)].slice(0, 20));
      const params = new URLSearchParams(window.location.search);
      if (params.get("taskId") === selectionAtSubmission) {
        params.set("taskId", taskId);
        setUrlPage(params, 1);
        writeSearchParams(params);
      }
      setSubmission((current) => JSON.stringify(current) === JSON.stringify(submission) ? emptySubmission : current);
      setHistoryRefresh((value) => value + 1);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setSubmissionError(reason === "unavailable"
        ? "Research submission is not connected yet. The request could not be confirmed."
        : reason === "session"
          ? "Your session could not be verified. Sign in again before submitting research."
          : reason === "response"
            ? "The research service did not return the required accepted-task response. No result is shown."
            : "The submission outcome could not be confirmed. A task may have been created. Check history before retrying.");
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  }

  function applyHistoryFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dateValidation = calendarDateRangeError(filters.from, filters.to);
    if (dateValidation) {
      setFilterError(dateValidation.message);
      return;
    }
    setFilterError("");
    const params = new URLSearchParams(search);
    for (const key of ["q", "status", "from", "to"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadMore() {
    if (moreError) {
      setLoadingMore(true);
      setMoreError("");
      setHistoryRefresh((value) => value + 1);
      return;
    }
    if (!nextCursor || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    setMoreError("");
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  function startFollowUp() {
    questionInputRef.current?.focus();
  }

  const displayedTaskIds = selectedTaskId ? [selectedTaskId, ...trackedTaskIds.filter((id) => id !== selectedTaskId)] : trackedTaskIds;

  return (
    <div className="page-container py-page">
      <PageHeader eyebrow="Research workspace" title="Research" description="Submit a focused question, follow the service-reported task, and review any returned report and sources." actions={<Button type="button" variant="outline" onClick={() => setHistoryRefresh((value) => value + 1)} disabled={historyStatus === "loading"}>{historyStatus === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />} Refresh history</Button>} />

      <section aria-labelledby="research-process-title" className="mt-6 grid gap-4 border-y border-border bg-muted/20 px-4 py-5 sm:grid-cols-[auto_1fr] sm:items-start sm:px-6">
        <div className="flex size-10 items-center justify-center rounded-md border border-border bg-background text-primary"><Microscope aria-hidden="true" className="size-5" /></div>
        <div><h2 id="research-process-title" className="type-subheading font-editorial">From question to report</h2><p className="type-body mt-1 max-w-reading text-muted-foreground">Accepted requests run asynchronously. Task status, progress, sources and reports appear here when returned by the research service. Acceptance does not mean the research is complete.</p></div>
      </section>

      <section aria-labelledby="new-research-title" className="mt-8">
        <div className="mb-4"><p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">01 / Define</p><h2 id="new-research-title" className="type-heading font-editorial tracking-tight">Start new research</h2><p className="text-ui mt-1 text-muted-foreground">Describe one focused question. Topic and source scope are optional.</p></div>
        <form onSubmit={submitResearch} noValidate className="space-y-6 rounded-lg border border-border bg-card p-4 sm:p-6" aria-label="New research form">
          <label className="block space-y-1.5"><span className="text-sm font-medium">Research question</span><Textarea ref={questionInputRef} id="research-question" className="min-h-32" required minLength={20} maxLength={2000} value={submission.question} onChange={(event) => updateSubmission((current) => ({ ...current, question: event.target.value }))} aria-invalid={Boolean(fieldErrors.question) || undefined} aria-describedby={fieldErrors.question ? "research-question-error research-question-help" : "research-question-help"} placeholder="What question should the research investigate?" /><span id="research-question-help" className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground"><span>20–2,000 characters. Ask one specific, answerable question.</span><span aria-live="polite">{submission.question.length.toLocaleString()} / 2,000</span></span>{fieldErrors.question && <span id="research-question-error" className="block text-sm text-destructive" role="alert">{fieldErrors.question}</span>}</label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><label htmlFor="research-topic" className="text-sm font-medium">Topic (optional)</label><Input id="research-topic" maxLength={120} value={submission.topic} onChange={(event) => updateSubmission((current) => ({ ...current, topic: event.target.value }))} aria-invalid={Boolean(fieldErrors.topic) || undefined} aria-describedby={fieldErrors.topic ? "research-topic-error" : undefined} placeholder="Focus area" />{fieldErrors.topic && <span id="research-topic-error" className="block text-sm text-destructive" role="alert">{fieldErrors.topic}</span>}<span className="block text-xs text-muted-foreground">Add a subject area to help frame the question.</span></div>
            <div className="space-y-1.5"><label htmlFor="research-depth" className="text-sm font-medium">Research depth</label><select id="research-depth" value={submission.depth} onChange={(event) => updateSubmission((current) => ({ ...current, depth: event.target.value as ResearchSubmissionValues["depth"] }))} className="h-control w-full rounded-md border border-input bg-background px-3 text-ui"><option value="quick">Quick</option><option value="standard">Standard</option><option value="detailed">Detailed</option></select><span className="block text-xs text-muted-foreground">Sets the requested depth; actual coverage depends on service results.</span></div>
          </div>

          <fieldset className="space-y-3 rounded-md border border-border bg-muted/20 p-4">
            <legend className="px-1 text-sm font-medium">Source scope (optional)</legend>
            <p className="max-w-reading text-xs leading-relaxed text-muted-foreground">Choose source types and publication dates to send as research scope. These are request preferences, not a guarantee of available sources.</p>
            <div className="flex flex-wrap gap-x-6 gap-y-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={submission.resourceTypes.includes("web")} onChange={(event) => changeResourceType("web", event.target.checked)} className="size-4 accent-primary" /> Web sources</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={submission.resourceTypes.includes("academic")} onChange={(event) => changeResourceType("academic", event.target.checked)} className="size-4 accent-primary" /> Academic sources</label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5"><span className="text-xs font-medium">Published from</span><Input type="date" value={submission.since} onChange={(event) => updateSubmission((current) => ({ ...current, since: event.target.value }))} aria-invalid={Boolean(fieldErrors.since) || undefined} aria-describedby={fieldErrors.since ? "research-since-error" : undefined} />{fieldErrors.since && <span id="research-since-error" className="block text-sm text-destructive" role="alert">{fieldErrors.since}</span>}</label>
              <label className="space-y-1.5"><span className="text-xs font-medium">Published through</span><Input type="date" value={submission.until} onChange={(event) => updateSubmission((current) => ({ ...current, until: event.target.value }))} aria-invalid={Boolean(fieldErrors.until) || undefined} aria-describedby={fieldErrors.until ? "research-until-error" : undefined} />{fieldErrors.until && <span id="research-until-error" className="block text-sm text-destructive" role="alert">{fieldErrors.until}</span>}</label>
            </div>
          </fieldset>

          {submissionError && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{submissionError}</p>}
          {acceptedTask && <div role="status" className="rounded-md border border-primary/20 bg-primary/5 px-3 py-3 text-sm"><p className="font-medium">Research request accepted by the service.</p><p className="mt-1 text-muted-foreground">Current service status: {acceptedTask.status} · Task {acceptedTask.id}. No completed report is implied.</p></div>}
          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"><p id="research-submission-readiness" className="max-w-reading text-xs leading-relaxed text-muted-foreground">{submissionAvailable ? "This sends your question and optional scope to the authenticated research API. No answer is generated in this interface." : "Research submission is unavailable. You can edit your draft here; it will not be sent."}</p><Button type="submit" aria-describedby="research-submission-readiness" disabled={!submissionAvailable || submitting} className="shrink-0">{submitting && <LoaderCircle aria-hidden="true" className="animate-spin" />}{submitting ? "Submitting..." : "Submit research"}</Button></div>
        </form>
      </section>

      {displayedTaskIds.length > 0 && <section aria-labelledby="research-progress-title" className="mt-10 border-t border-border pt-8">
        <div className="mb-4"><p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">02 / Review</p><h2 id="research-progress-title" className="type-heading font-editorial tracking-tight">Task workspace</h2><p className="text-ui mt-1 text-muted-foreground">Review the selected task and tasks tracked in this browser tab.</p></div>
        <div className="space-y-3">{displayedTaskIds.map((taskId) => <ResearchTaskProgress key={taskId} taskId={taskId} initialQuestion={history.find((item) => item.id === taskId)?.question ?? (acceptedTask?.id === taskId ? acceptedTask.question : undefined)} onFollowUp={startFollowUp} />)}</div>
      </section>}

      <section aria-labelledby="research-history-title" className="mt-10 border-t border-border pt-8">
        <div className="mb-4"><p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Archive</p><h2 id="research-history-title" className="type-heading font-editorial tracking-tight">Research history</h2><p className="text-ui mt-1 text-muted-foreground">Recent research projects and tasks from your authorized account.</p></div>
        <form onSubmit={applyHistoryFilters} className="mb-4 grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_12rem_10rem_10rem_auto] xl:items-end" aria-label="Research history filters">
          <label className="space-y-1"><span className="text-xs font-medium">Search research</span><Input value={filters.query} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} maxLength={200} placeholder="Question or project" /></label>
          <label className="space-y-1"><span className="text-xs font-medium">Status</span><select value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All statuses</option><option value="submitted">Submitted</option><option value="queued">Queued</option><option value="running">In progress</option><option value="retrieving_sources">Retrieving sources</option><option value="analyzing_evidence">Analyzing evidence</option><option value="preparing_report">Preparing report</option><option value="searching">Searching (legacy)</option><option value="analyzing">Analyzing (legacy)</option><option value="synthesizing">Synthesizing (legacy)</option><option value="completed">Completed</option><option value="completed_with_limitations">Partial results</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></label>
           <label className="space-y-1"><span className="text-xs font-medium">From</span><Input type="date" value={filters.from} aria-invalid={Boolean(filterError) || undefined} aria-describedby={filterError ? "research-history-date-error" : undefined} onChange={(event) => { setFilterError(""); setFilters((current) => ({ ...current, from: event.target.value })); }} /></label>
           <label className="space-y-1"><span className="text-xs font-medium">To</span><Input type="date" value={filters.to} aria-invalid={Boolean(filterError) || undefined} aria-describedby={filterError ? "research-history-date-error" : undefined} onChange={(event) => { setFilterError(""); setFilters((current) => ({ ...current, to: event.target.value })); }} /></label>
          <Button type="submit" variant="outline" disabled={historyStatus === "loading"}>Filter history</Button>
           {filterError && <p id="research-history-date-error" role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-5">{filterError}</p>}
        </form>

        {historyStatus === "loading" && <p role="status" className="rounded-md border border-border px-4 py-7 text-center text-sm text-muted-foreground">Loading research history...</p>}
        {historyStatus === "error" && <div role="alert" className="rounded-md border border-border px-4 py-6 text-center"><p className="text-sm">{historyError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/research</p><Button type="button" variant="outline" className="mt-3" onClick={() => setHistoryRefresh((value) => value + 1)}>Retry history</Button></div>}
        {historyStatus === "ready" && historyIncomplete && <p role="note" className="mb-3 text-sm text-muted-foreground">Some history entries had invalid task IDs and are not shown.</p>}
        {historyStatus === "ready" && history.length === 0 && !nextCursor && !moreError && <p className="rounded-md border border-border px-4 py-8 text-center text-sm text-muted-foreground">{historyIncomplete ? "No usable research history entries are shown." : "No research history matches these filters."}</p>}
        {historyStatus === "ready" && history.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">{history.map((item) => {
          const hasReport = item.status === "completed" || item.status === "completed_with_limitations";
          const reportVisible = displayedTaskIds.includes(item.id);
          return <li key={item.id} className="py-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0"><h3 className="break-words text-sm font-medium leading-relaxed [overflow-wrap:anywhere]">{item.question}</h3>{item.projectName && <p className="mt-1 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">Project: {item.projectName}</p>}<p className="mt-1 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">Task {item.id} · Submitted {formatDiscoverDate(item.createdAt)}</p></div>
              <div className="flex shrink-0 flex-wrap items-center gap-2"><Badge variant={researchStatusVariant(item.status)}>{researchStatusLabel(item.status)}</Badge><Button type="button" variant="outline" size="sm" aria-current={selectedTaskId === item.id ? "true" : undefined} onClick={() => {
                if (selectedTaskId === item.id) {
                  document.getElementById(researchTaskElementId(item.id))?.focus();
                  return;
                }
                focusTaskId.current = item.id;
                const params = new URLSearchParams(window.location.search);
                params.set("taskId", item.id);
                writeSearchParams(params);
              }}>{reportVisible ? (hasReport ? "Go to report" : "Go to task") : (hasReport ? "View report" : "View task")}</Button></div>
            </div>
          </li>;
        })}</ul>}
        {moreError && <p role="alert" className="mt-3 text-sm text-destructive">{moreError}</p>}
        {historyStatus === "ready" && (moreError || (nextCursor && urlPage.page < MAX_URL_PAGE)) && <div className="mt-4 text-center"><Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more..." : moreError ? "Retry loading research" : "Load more research"}</Button></div>}
      </section>
    </div>
  );
}
