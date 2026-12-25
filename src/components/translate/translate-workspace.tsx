"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Clipboard, Languages, LoaderCircle, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { createRequestId, fetchApi as fetch } from "@/lib/api/client";
import {
  parseTranslateCapabilities,
  parseTranslationResult,
  parseTranslationHistory,
  parseTranslationTask,
  type TranslateCapabilities,
  type TranslationHistoryItem,
  type TranslateMode,
  type TranslationResult,
} from "@/lib/translate/contracts";

type OperationState = "idle" | "submitting" | "polling" | "status-error";
type PendingTranslation = { text: string; sourceLanguage: string; targetLanguage: string; mode: TranslateMode; style: string | null };
type DisplayResult = TranslationResult & { sourceText: string; requestedSourceLanguage: string };

function languageName(code: string, capabilities: TranslateCapabilities | null) {
  return capabilities?.languages.find((language) => language.code === code)?.label ?? code;
}

function resultMatchesRequest(result: TranslationResult, request: PendingTranslation, capabilities: TranslateCapabilities) {
  if (result.mode !== request.mode || result.targetLanguage !== request.targetLanguage) return false;
  if (result.sourceLanguage && !capabilities.languages.some((language) => language.code === result.sourceLanguage)) return false;
  if (request.sourceLanguage !== "auto" && result.sourceLanguage && result.sourceLanguage !== request.sourceLanguage) return false;
  if (request.mode === "translate" && result.style !== null) return false;
  if (request.mode === "simplify" && result.style && result.style !== request.style) return false;
  return true;
}

function operationError(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again before translating.";
  if (status === 403) return "You are not authorized to use this translation service.";
  if (status === 404) return "The translation service is not connected. No translation was produced.";
  if (status === 413) return "This text is too long for the translation service.";
  if (status === 429) return "The translation service has reached a rate or usage limit. Your source text is preserved; try again later.";
  if (status === 503 || status === 502 || status === 504) return "The translation provider is unavailable. Your source text is preserved; try again later.";
  return "The translation service could not complete this request. No result is shown.";
}

function taskStatusError(status: number) {
  if (status === 401) return "Your session expired before the translation task status could be checked. Sign in, then retry the status check.";
  if (status === 403) return "You are not authorized to check this translation task. Its result is unavailable.";
  if (status === 404) return "The translation task status is unavailable. No result is shown; retry checking this task before submitting another request.";
  return "The translation task status could not be confirmed. It may still be processing; retry the status check before submitting again.";
}

export function TranslateWorkspace() {
  const [capabilities, setCapabilities] = useState<TranslateCapabilities | null>(null);
  const [capabilityState, setCapabilityState] = useState<"loading" | "ready" | "error">("loading");
  const [capabilityError, setCapabilityError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [sourceText, setSourceText] = useState("");
  const [sourceLanguage, setSourceLanguage] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("");
  const [mode, setMode] = useState<TranslateMode>("translate");
  const [style, setStyle] = useState("");
  const [operationState, setOperationState] = useState<OperationState>("idle");
  const [operationErrorText, setOperationErrorText] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [result, setResult] = useState<DisplayResult | null>(null);
  const [completionMessage, setCompletionMessage] = useState("");
  const [taskId, setTaskId] = useState("");
  const [history, setHistory] = useState<TranslationHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [pending, setPending] = useState<PendingTranslation | null>(null);
  const [pollRetryKey, setPollRetryKey] = useState(0);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const submitController = useRef<AbortController | null>(null);
  const submissionRequest = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setCapabilityState("loading");
    setCapabilityError("");
    setCapabilities(null);
    void fetch("/api/v1/translate/capabilities", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseTranslateCapabilities(await response.json());
        if (!parsed) throw new Error("response");
        setCapabilities(parsed);
        setSourceLanguage(parsed.autoDetect ? "auto" : parsed.languages[0]?.code ?? "");
        setTargetLanguage(parsed.languages[1]?.code ?? parsed.languages[0]?.code ?? "");
        setStyle(parsed.simplificationStyles[0]?.code ?? "");
        setCapabilityState("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        setCapabilityError(reason === "401" ? "Your session could not be verified. Sign in again to access translation." : "Translation capabilities are unavailable. No provider or supported languages are assumed.");
        setCapabilityState("error");
      });
    return () => controller.abort();
  }, [refreshKey]);

  useEffect(() => {
    if (!capabilities?.enabled) return;
    const controller = new AbortController();
    setHistoryError("");
    void fetch("/api/v1/translate", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseTranslationHistory(await response.json());
        if (!parsed) throw new Error("response");
        setHistory(parsed.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError("Recent translation history is unavailable. Existing tasks remain available by their task links.");
      });
    return () => controller.abort();
  }, [capabilities, historyRefreshKey]);

  useEffect(() => {
    if (!taskId || !pending || !capabilities) return;
    const request = pending;
    const activeCapabilities = capabilities;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    let controller: AbortController | undefined;
    async function poll() {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/v1/translate/${encodeURIComponent(taskId)}`, { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const task = parseTranslationTask(await response.json());
        if (!task || task.id !== taskId) throw new Error("response");
        if (!alive) return;
        if (task.status === "queued" || task.status === "running") {
          timer = setTimeout(() => void poll(), 3000);
          return;
        }
        if (task.status === "failed") {
          setOperationErrorText(task.failure ?? "The translation task failed. No result is shown.");
          setOperationState("idle");
          setTaskId("");
          setPending(null);
          return;
        }
        if (task.status === "cancelled") {
          setOperationErrorText("The translation task was cancelled. No output was produced.");
          setOperationState("idle");
          setTaskId("");
          setPending(null);
          setHistoryRefreshKey((value) => value + 1);
          return;
        }
        if (!task.result) throw new Error("response");
        if (!resultMatchesRequest(task.result, request, activeCapabilities)) {
          setOperationErrorText("The completed task returned metadata that did not match the requested operation. No result is shown.");
          setOperationState("idle");
          setTaskId("");
          setPending(null);
          return;
        }
        setResult({ ...task.result, style: request.style, sourceText: request.text, requestedSourceLanguage: request.sourceLanguage });
        setCompletionMessage(task.result.mode === "simplify" ? "Simplification complete." : "Translation complete.");
        setOperationErrorText("");
        setOperationState("idle");
        setTaskId("");
        setPending(null);
        setHistoryRefreshKey((value) => value + 1);
      } catch (error) {
        if (!alive || controller?.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        const status = Number(reason);
        setOperationErrorText(Number.isInteger(status) && status > 0 ? taskStatusError(status) : reason === "response" ? "The translation service returned an unreadable task status. No result is shown; retry checking this task before submitting again." : taskStatusError(0));
        setOperationState("status-error");
      }
    }

    void poll();
    return () => {
      alive = false;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [taskId, pending, pollRetryKey, capabilities]);

  function cancelCurrentOperation() {
    submitController.current?.abort();
    submitController.current = null;
    setTaskId("");
    setPending(null);
    setOperationState("idle");
    setOperationErrorText("");
    setFieldError("");
    setCopyState("idle");
    setCompletionMessage("");
  }

  function retryTaskStatus() {
    if (!taskId || !pending || operationState !== "status-error") return;
    setOperationErrorText("");
    setOperationState("polling");
    setPollRetryKey((value) => value + 1);
  }

  async function cancelTranslationTask() {
    if (!taskId) {
      cancelCurrentOperation();
      return;
    }
    try {
      const response = await fetch(`/api/v1/translate/${encodeURIComponent(taskId)}/cancel`, {
        method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ reason: "user_requested" }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const task = parseTranslationTask(await response.json());
      if (!task || task.id !== taskId) throw new Error("response");
      if (task.status === "cancelled") {
        setTaskId("");
        setPending(null);
        setOperationState("idle");
        setOperationErrorText("The translation task was cancelled. No output was produced.");
        setHistoryRefreshKey((value) => value + 1);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setOperationErrorText(taskStatusError(Number(reason) || 0));
      setOperationState("status-error");
    }
  }

  function validate() {
    if (!capabilities?.enabled) return "Translation is not enabled by the backend.";
    if (!sourceText.trim()) return "Enter text to translate or simplify.";
    if (sourceText.length > capabilities.maxInputCharacters) return `Text must be ${capabilities.maxInputCharacters.toLocaleString()} characters or fewer.`;
    const sourceIsAuto = sourceLanguage === "auto" && capabilities.autoDetect;
    if (mode === "translate" && capabilities.languages.length < 2 && !(sourceIsAuto && capabilities.languages.length > 0)) return "Translation is unavailable because the service has not configured two distinct languages or automatic detection.";
    if (!sourceIsAuto && !capabilities.languages.some((language) => language.code === sourceLanguage)) return "Choose a source language supported by the service.";
    if (!capabilities.languages.some((language) => language.code === targetLanguage)) return "Choose a target language supported by the service.";
    if (mode === "translate" && !sourceIsAuto && sourceLanguage === targetLanguage) return "Choose different source and target languages for translation.";
    if (mode === "simplify" && !capabilities.simplificationStyles.some((option) => option.code === style)) return "Choose a simplification style supported by the service.";
    return "";
  }

  async function submit() {
    if (submitController.current) return;
    const validationError = validate();
    setFieldError(validationError);
    setOperationErrorText("");
    setCopyState("idle");
    setCompletionMessage("");
    if (validationError || !capabilities) return;
    const request: PendingTranslation = { text: sourceText, sourceLanguage, targetLanguage, mode, style: mode === "simplify" ? style : null };
    const body = { text: request.text, sourceLanguage: request.sourceLanguage, targetLanguage: request.targetLanguage, mode: request.mode, ...(request.style ? { style: request.style } : {}) };
    const fingerprint = JSON.stringify(body);
    const pendingRequest = submissionRequest.current?.fingerprint === fingerprint
      ? submissionRequest.current
      : { fingerprint, key: createRequestId() };
    submissionRequest.current = pendingRequest;
    const controller = new AbortController();
    submitController.current = controller;
    setOperationState("submitting");
    try {
      const response = await fetch("/api/v1/translate", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": pendingRequest.key },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 202) {
        const task = parseTranslationTask(await response.json());
        if (!task) throw new Error("response");
        if (submissionRequest.current?.key === pendingRequest.key) submissionRequest.current = null;
        setPending(request);
        if (task.status === "completed" && task.result) {
          if (!resultMatchesRequest(task.result, request, capabilities)) throw new Error("The service returned a result that did not match the requested operation.");
          setResult({ ...task.result, style: request.style, sourceText: request.text, requestedSourceLanguage: request.sourceLanguage });
          setCompletionMessage(task.result.mode === "simplify" ? "Simplification complete." : "Translation complete.");
          setOperationState("idle");
          setPending(null);
        } else if (task.status === "failed") {
          throw new Error(task.failure ?? "The translation task failed. No result is shown.");
        } else if (task.status === "cancelled") {
          setOperationErrorText("The translation task was cancelled. No output was produced.");
          setOperationState("idle");
          setPending(null);
          setHistoryRefreshKey((value) => value + 1);
        } else {
          setTaskId(task.id);
          setOperationState("polling");
        }
      } else {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseTranslationResult(await response.json());
        if (!parsed || !resultMatchesRequest(parsed, request, capabilities)) throw new Error("response");
        if (submissionRequest.current?.key === pendingRequest.key) submissionRequest.current = null;
        setResult({ ...parsed, style: request.style, sourceText: request.text, requestedSourceLanguage: request.sourceLanguage });
        setCompletionMessage(parsed.mode === "simplify" ? "Simplification complete." : "Translation complete.");
        setOperationState("idle");
        setHistoryRefreshKey((value) => value + 1);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof Error ? error.message : "request";
      const status = Number(reason);
      setOperationErrorText(Number.isInteger(status) && status > 0 ? operationError(status) : reason === "response" ? "The translation service did not return a valid result. No translation is shown." : reason === "The service returned a result that did not match the requested operation." || reason === "The translation service reported that this task failed." ? reason : operationError(0));
      setTaskId("");
      setPending(null);
      setOperationState("idle");
    } finally {
      if (submitController.current === controller) submitController.current = null;
    }
  }

  async function copyResult() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.output);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  function resetWorkspace() {
    cancelCurrentOperation();
    setResult(null);
    setSourceText("");
    setMode("translate");
    setSourceLanguage(capabilities?.autoDetect ? "auto" : capabilities?.languages[0]?.code ?? "");
    setTargetLanguage(capabilities?.languages[1]?.code ?? capabilities?.languages[0]?.code ?? "");
    setStyle(capabilities?.simplificationStyles[0]?.code ?? "");
  }

  const busy = operationState !== "idle";
  const canTranslate = capabilityState === "ready" && Boolean(capabilities?.enabled);
  const translationConfigured = Boolean(capabilities && (capabilities.languages.length > 1 || (capabilities.autoDetect && capabilities.languages.length > 0)));
  const canRunOperation = canTranslate && (mode === "translate" ? translationConfigured : Boolean(capabilities?.simplificationStyles.length));
  const lengthError = capabilities && sourceText.length > capabilities.maxInputCharacters ? `Text must be ${capabilities.maxInputCharacters.toLocaleString()} characters or fewer.` : "";
  const displayedFieldError = lengthError || fieldError;
  const sourceLanguageInvalid = displayedFieldError.startsWith("Choose a source") || displayedFieldError.startsWith("Choose different source");
  const targetLanguageInvalid = displayedFieldError.startsWith("Choose a target") || displayedFieldError.startsWith("Choose different source");
  const styleInvalid = displayedFieldError.startsWith("Choose a simplification style");
  const textInvalid = displayedFieldError.startsWith("Enter text") || displayedFieldError.startsWith("Text must be");
  const resultIsPrevious = result && (result.sourceText !== sourceText || result.requestedSourceLanguage !== sourceLanguage || result.targetLanguage !== targetLanguage || result.mode !== mode || (mode === "simplify" && result.style !== null && result.style !== style) || busy || Boolean(operationErrorText));

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Language intelligence" title="Translate" description="Work with source text and service-returned translations side by side. Available languages and styles depend on the service." />

    {capabilityState === "loading" && <p role="status" className="mt-6 rounded-lg border border-border px-4 py-4 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin motion-reduce:animate-none" />Loading translation capabilities...</p>}
    {capabilityState === "error" && <div role="alert" className="mt-6 flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm">{capabilityError}</p><p className="mt-1 text-xs text-muted-foreground">Required API: GET /api/v1/translate/capabilities. No language support or translation is invented.</p></div><Button type="button" variant="outline" onClick={() => setRefreshKey((current) => current + 1)}>Retry capabilities</Button></div>}
    {capabilityState === "ready" && capabilities && !capabilities.enabled && <p role="status" className="mt-6 rounded-lg border border-border px-4 py-4 text-sm text-muted-foreground">The backend has not enabled translation. Your source text will remain local and no output can be generated.</p>}

    <section aria-label="Translation workspace" className="mt-7 space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Choose an operation</legend>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={mode === "translate" ? "default" : "outline"} aria-pressed={mode === "translate"} disabled={!translationConfigured || busy} onClick={() => { cancelCurrentOperation(); setMode("translate"); }}>Translate</Button>
          <Button type="button" variant={mode === "simplify" ? "default" : "outline"} aria-pressed={mode === "simplify"} disabled={!capabilities?.simplificationStyles.length || busy} onClick={() => { cancelCurrentOperation(); setMode("simplify"); }}>Simplify</Button>
        </div>
      </fieldset>

      {canTranslate && !translationConfigured && <p role="status" className="rounded-lg border border-warning/20 bg-warning-soft px-4 py-3 text-sm leading-relaxed">The service has not configured two distinct translation languages or automatic source detection. Translation is unavailable with these capabilities; no output will be generated. Simplification may still be available.</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5"><span className="text-sm font-medium">Source language</span><NativeSelect controlSize="lg" aria-label="Source language" aria-invalid={sourceLanguageInvalid || undefined} aria-describedby={sourceLanguageInvalid ? "translate-field-error" : undefined} value={sourceLanguage} disabled={!capabilities || !capabilities.enabled || busy} onChange={(event) => { cancelCurrentOperation(); setSourceLanguage(event.target.value); }}><option value="" disabled>{capabilityState === "loading" ? "Loading languages..." : "No supported languages available"}</option>{capabilities?.autoDetect && <option value="auto">Detect automatically</option>}{capabilities?.languages.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}</NativeSelect></label>
        <label className="space-y-1.5"><span className="text-sm font-medium">Target language</span><NativeSelect controlSize="lg" aria-label="Target language" aria-invalid={targetLanguageInvalid || undefined} aria-describedby={targetLanguageInvalid ? "translate-field-error" : undefined} value={targetLanguage} disabled={!capabilities || !capabilities.enabled || busy} onChange={(event) => { cancelCurrentOperation(); setTargetLanguage(event.target.value); }}><option value="" disabled>{capabilityState === "loading" ? "Loading languages..." : "No supported languages available"}</option>{capabilities?.languages.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}</NativeSelect></label>
      </div>

      {mode === "simplify" && capabilities?.simplificationStyles.length ? <label className="block space-y-1.5"><span className="text-sm font-medium">Simplification style</span><NativeSelect controlSize="lg" aria-label="Simplification style" aria-invalid={styleInvalid || undefined} aria-describedby={styleInvalid ? "translate-field-error" : undefined} value={style} disabled={!capabilities.enabled || busy} onChange={(event) => { cancelCurrentOperation(); setStyle(event.target.value); }}>{capabilities.simplificationStyles.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}</NativeSelect></label> : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section aria-labelledby="translate-source-title" className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="translate-source-title" className="font-editorial text-xl">Original text</h2><span className="text-xs text-muted-foreground">{sourceText.length.toLocaleString()}{capabilities ? ` / ${capabilities.maxInputCharacters.toLocaleString()}` : " characters"}</span></div>
          <Textarea aria-label="Source text" dir="auto" aria-invalid={textInvalid || undefined} aria-describedby={textInvalid ? "translate-field-error" : undefined} value={sourceText} onChange={(event) => { cancelCurrentOperation(); setSourceText(event.target.value); }} placeholder="Paste or type text in a supported language..." className="min-h-56 resize-y break-words text-start leading-relaxed [overflow-wrap:anywhere] sm:min-h-72" />
          {displayedFieldError && <p id="translate-field-error" role="alert" className="mt-2 text-sm text-destructive">{displayedFieldError}</p>}
          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center"><Button type="button" onClick={() => void submit()} disabled={!canRunOperation || busy}>{(operationState === "polling" || operationState === "submitting") && <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{operationState === "polling" ? "Processing..." : operationState === "submitting" ? "Submitting..." : operationState === "status-error" ? "Status unavailable" : mode === "translate" ? "Translate text" : "Simplify text"}</Button>{busy && <Button type="button" variant="outline" onClick={() => void cancelTranslationTask()}>Cancel operation</Button>}<Button type="button" variant="outline" onClick={() => { cancelCurrentOperation(); setSourceText(""); setResult(null); }} disabled={!sourceText && !result}><Trash2 aria-hidden="true" />Clear</Button><Button type="button" variant="ghost" onClick={resetWorkspace}><RotateCcw aria-hidden="true" />Reset</Button></div>
          {capabilities && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">The service receives your text only when you submit. Source text is retained separately from every returned result.</p>}
          {busy && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Editing or clearing stops checking this request in this browser; it may still be processing on the service.</p>}
        </section>

        <section aria-labelledby="translate-result-title" className="min-w-0 rounded-xl border border-border bg-muted/20 p-4 shadow-soft sm:p-6">
          <p role="status" aria-atomic="true" className="sr-only">{completionMessage}</p>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 id="translate-result-title" className="font-editorial text-xl">{result?.mode === "simplify" ? "Simplified content" : "Translation output"}</h2>{result && <Button type="button" variant="outline" size="sm" onClick={() => void copyResult()}><Clipboard aria-hidden="true" />Copy</Button>}</div>
          {resultIsPrevious && <p role="status" className="mb-3 rounded-md border border-warning/20 bg-warning-soft px-3 py-2 text-sm">Previous result: it may not reflect the current text or selections.</p>}
          {result && <p className="mb-3 text-xs leading-relaxed text-muted-foreground">Copy requires clipboard access in your browser. If unavailable, select the output and copy it manually. Download is not available here.</p>}
          {operationErrorText && <div role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"><p>{operationErrorText}</p>{taskId && pending && <Button type="button" variant="outline" size="sm" className="mt-2" disabled={operationState === "polling"} onClick={retryTaskStatus}><RotateCcw aria-hidden="true" />Retry task status</Button>}{!taskId && <p className="mt-2 text-xs">Your source text is preserved so you can adjust the request or retry.</p>}</div>}
          {busy && operationState !== "status-error" && <p role="status" className="mb-3 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin motion-reduce:animate-none" />{operationState === "polling" ? "Waiting for the translation service..." : "Sending text to the translation service..."}</p>}
          {result ? <><p className="mb-3 text-xs text-muted-foreground">{result.mode === "simplify" ? `Simplified content · Target: ${languageName(result.targetLanguage, capabilities as TranslateCapabilities)} · Requested style: ${capabilities?.simplificationStyles.find((option) => option.code === result.style)?.label ?? capabilities?.simplificationStyles.find((option) => option.code === style)?.label ?? "not available"}` : `${result.requestedSourceLanguage === "auto" ? result.sourceLanguage ? `Detected source: ${languageName(result.sourceLanguage, capabilities as TranslateCapabilities)}` : "Detected source: not reported (automatic detection requested)" : `Source: ${languageName(result.requestedSourceLanguage, capabilities as TranslateCapabilities)}`} · Target: ${languageName(result.targetLanguage, capabilities as TranslateCapabilities)}`}</p><div lang={result.targetLanguage} dir="auto" className="min-h-56 whitespace-pre-wrap break-words rounded-md border border-border bg-background p-3 text-start text-sm leading-relaxed sm:min-h-72 sm:p-4">{result.output}</div>{copyState === "copied" && <p role="status" className="mt-2 text-xs text-muted-foreground"><Check aria-hidden="true" className="mr-1 inline size-3" />Copied to clipboard.</p>}{copyState === "error" && <p role="alert" className="mt-2 text-xs text-destructive">Could not access the clipboard. Select and copy the result manually.</p>}<details className="mt-4 rounded-md border border-border bg-background p-3"><summary className="cursor-pointer text-sm font-medium">View original text submitted</summary><p lang={result.requestedSourceLanguage === "auto" ? undefined : result.requestedSourceLanguage} dir="auto" className="mt-3 whitespace-pre-wrap break-words text-start text-sm leading-relaxed">{result.sourceText}</p></details></> : <div role="region" aria-label="Translation result" aria-live="polite" className="flex min-h-56 items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-sm leading-relaxed text-muted-foreground sm:min-h-72">{canTranslate ? <span><Languages aria-hidden="true" className="mx-auto mb-3 size-6" />Your translated or simplified text will appear here after the service returns a result.</span> : <span>A result will appear only after a translation service is configured and returns real output.</span>}</div>}
        </section>
      </div>
    </section>

    {canTranslate && <section aria-label="Recent translations" className="mt-8 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-editorial text-xl">Recent translations</h2><p className="mt-1 text-sm text-muted-foreground">Task status and source previews are saved to your account.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setHistoryRefreshKey((value) => value + 1)}>Refresh history</Button></div>{historyError && <p role="alert" className="mt-3 text-sm text-destructive">{historyError}</p>}{!historyError && history.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No saved translation tasks yet.</p>}{history.length > 0 && <ul className="mt-4 divide-y divide-border">{history.map((item) => <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words text-sm font-medium">{item.text || (item.mode === "simplify" ? "Simplification" : "Translation")}</p><p className="mt-1 text-xs text-muted-foreground">{item.mode === "simplify" ? "Simplify" : "Translate"} · {item.status.replaceAll("_", " ")} · {new Date(item.createdAt).toLocaleString()}</p></div><span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-xs capitalize text-muted-foreground">{item.status}</span></li>)}</ul>}</section>}
  </div>;
}
