"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, MessageCircle, Plus, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDiscoverDate, isRecord } from "@/lib/discover/contracts";
import { parseDocumentChatAnswer, parseDocumentChatCapabilities, parseDocumentChatCitations, parseDocumentChatTask, parseDocumentConversation, type DocumentChatCapabilities, type DocumentChatCitation, type DocumentChatMessage, type DocumentConversationSummary } from "@/lib/documents/chat-contract";

type DocumentChatProps = { documentId: string; documentName: string; pageCount: number | null; onCitation: (page: number) => void };
type PendingRequest = { message: string; clientRequestId: string; conversationId: string | null; localMessageId: string };
type ActiveTask = { taskId: string; request: PendingRequest; status: "queued" | "running" };
type StreamResult = { conversationId: string; messageId: string; content: string; citations: DocumentChatCitation[]; omittedCitations: number };

function errorReason(status: number) {
  if (status === 401) return "session";
  if (status === 403 || status === 404) return "unavailable";
  if (status === 413 || status === 422) return "invalid";
  if (status === 429) return "quota";
  return "request";
}

function chatErrorMessage(reason: string) {
  if (reason === "session") return "Your session could not be verified. Sign in again to chat about this document.";
  if (reason === "unavailable") return "Document chat is unavailable for this document or you do not have permission to use it.";
  if (reason === "invalid") return "The message was rejected because it is invalid or exceeds the document chat limit.";
  if (reason === "quota") return "The document chat service rejected this request because the account quota is unavailable or exceeded.";
  if (reason === "response") return "The document chat service returned an incomplete response. No unsupported citations were shown.";
  return "The document chat request could not be completed. The service did not confirm a response.";
}

function taskStatusErrorMessage(reason: string) {
  if (reason === "session") return "Your session expired before the document response status could be checked. Sign in, then retry the status check.";
  if (reason === "unavailable") return "The document response status is unavailable or access was denied. Its final state is unknown.";
  if (reason === "response") return "The document chat service returned an unreadable task status. Its final state is unknown.";
  return "The document chat service could not be reached. The response may still be processing; retry the status check.";
}

async function readEventStream(response: Response, documentId: string, pageCount: number | null, expectedConversationId: string | null, onDelta: (text: string) => void): Promise<StreamResult> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("response");
  const decoder = new TextDecoder();
  let buffer = "";
  let conversationId = "";
  let messageId = "";
  let content = "";
  let citations: DocumentChatCitation[] = [];
  let omittedCitations = 0;
  let completed = false;

  function handleFrame(frame: string) {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const data: unknown = JSON.parse(dataLines.join("\n"));
    if (!isRecord(data)) throw new Error("response");
    if (eventName === "start") {
      if (typeof data.conversationId === "string") {
        if ((expectedConversationId && data.conversationId !== expectedConversationId) || (conversationId && data.conversationId !== conversationId)) throw new Error("response");
        conversationId = data.conversationId;
      }
    } else if (eventName === "delta") {
      if (typeof data.text !== "string") throw new Error("response");
      content += data.text;
      if (content.length > 1_000_000) throw new Error("response");
      onDelta(data.text);
    } else if (eventName === "citations") {
      const parsed = parseDocumentChatCitations(data.citations, documentId, pageCount);
      citations = parsed.citations;
      omittedCitations = parsed.omitted;
    } else if (eventName === "done") {
      if (typeof data.conversationId === "string") {
        if ((expectedConversationId && data.conversationId !== expectedConversationId) || (conversationId && data.conversationId !== conversationId)) throw new Error("response");
        conversationId = data.conversationId;
      }
      if (typeof data.messageId === "string") messageId = data.messageId;
      completed = true;
    } else if (eventName === "error") {
      throw new Error("request");
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      if (buffer.length > 1_000_000) throw new Error("response");
      const trailingCR = !done && buffer.endsWith("\r");
      if (trailingCR) buffer = buffer.slice(0, -1);
      buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      if (trailingCR) buffer += "\r";
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) handleFrame(frame);
      if (done) break;
    }
    if (buffer.trim()) handleFrame(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!completed || !conversationId || !messageId || !content.trim()) throw new Error("response");
  return { conversationId, messageId, content, citations, omittedCitations };
}

function errorCode(error: unknown) {
  return error instanceof Error ? error.message : "request";
}

function generateRequestId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function fetchConversationSummaries(documentId: string): Promise<DocumentConversationSummary[] | null> {
  try {
    const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat`, { cache: "no-store", headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const result = parseDocumentChatCapabilities(await response.json(), documentId);
    return result?.conversations ?? null;
  } catch {
    return null;
  }
}

export function DocumentChat({ documentId, documentName, pageCount, onCitation }: DocumentChatProps) {
  const [capabilities, setCapabilities] = useState<DocumentChatCapabilities | null>(null);
  const [conversations, setConversations] = useState<DocumentConversationSummary[]>([]);
  const [capabilityStatus, setCapabilityStatus] = useState<"loading" | "ready" | "error">("loading");
  const [capabilityError, setCapabilityError] = useState("");
  const [capabilityRefresh, setCapabilityRefresh] = useState(0);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DocumentChatMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [draft, setDraft] = useState("");
  const [sendState, setSendState] = useState<"idle" | "sending" | "streaming" | "queued" | "running">("idle");
  const [streamDraft, setStreamDraft] = useState("");
  const [streamOmittedCitations, setStreamOmittedCitations] = useState(0);
  const [chatError, setChatError] = useState("");
  const [retryRequest, setRetryRequest] = useState<PendingRequest | null>(null);
  const [retryTask, setRetryTask] = useState<{ taskId: string; request: PendingRequest } | null>(null);
  const [activeTask, setActiveTask] = useState<ActiveTask | null>(null);
  const [taskStatusText, setTaskStatusText] = useState("");
  const [taskStatusError, setTaskStatusError] = useState("");
  const [taskStatusRefresh, setTaskStatusRefresh] = useState(0);
  const sendController = useRef<AbortController | null>(null);
  const historyController = useRef<AbortController | null>(null);
  const historyRequestId = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    setCapabilityStatus("loading");
    void fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat`, { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(errorReason(response.status));
        const result = parseDocumentChatCapabilities(await response.json(), documentId);
        if (!result) throw new Error("response");
        setCapabilities(result.capabilities);
        setConversations(result.conversations);
        setCapabilityStatus("ready");
        setCapabilityError("");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setCapabilityStatus("error");
        setCapabilityError(chatErrorMessage(errorCode(error)));
      });
    return () => {
      controller.abort();
      sendController.current?.abort();
      historyController.current?.abort();
      historyRequestId.current += 1;
    };
  }, [capabilityRefresh, documentId]);

  useEffect(() => {
    if (!activeTask) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const poll = async () => {
      controller = new AbortController();
      try {
        const params = new URLSearchParams({ conversationId: activeTask.request.conversationId ?? "" });
        const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat/tasks/${encodeURIComponent(activeTask.taskId)}?${params}`, { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(errorReason(response.status));
        const task = parseDocumentChatTask(await response.json(), documentId, activeTask.taskId, pageCount);
        if (!task || task.conversationId !== activeTask.request.conversationId) throw new Error("response");
        if (stopped) return;
        setConversationId(task.conversationId);
        if (task.status === "queued" || task.status === "running") {
          setTaskStatusError("");
          setSendState(task.status);
          setTaskStatusText(task.status === "queued" ? "The document chat service queued this response." : "The document chat service is preparing this response.");
          timer = setTimeout(() => void poll(), 2000);
        } else if (task.status === "completed" && task.message) {
          setMessages((current) => [...current, task.message as DocumentChatMessage]);
          setActiveTask(null);
          setTaskStatusError("");
          setSendState("idle");
          setTaskStatusText("");
          setChatError("");
          setRetryTask(null);
          setRetryRequest(null);
          if (capabilities?.history) void fetchConversationSummaries(documentId).then((items) => { if (items) setConversations(items); });
        } else {
          setActiveTask(null);
          setTaskStatusError("");
          setSendState("idle");
          setTaskStatusText("");
          setChatError(task.status === "cancelled" ? "The document chat service reports that this response was cancelled." : task.failureMessage ?? "The document chat service reported that this response failed.");
          setRetryTask(task.retry ? { taskId: task.taskId, request: activeTask.request } : null);
        }
      } catch (error) {
        if (stopped || controller?.signal.aborted) return;
        setTaskStatusError(taskStatusErrorMessage(errorCode(error)));
        setSendState("idle");
        setTaskStatusText("");
      }
    };

    void poll();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [activeTask, capabilities?.history, documentId, pageCount, taskStatusRefresh]);

  async function selectConversation(nextId: string) {
    historyController.current?.abort();
    const requestId = ++historyRequestId.current;
    setConversationId(nextId || null);
    setMessages([]);
    setHistoryError("");
    setRetryRequest(null);
    setRetryTask(null);
    if (!nextId || !capabilities?.history) {
      setHistoryLoading(false);
      return;
    }
    const controller = new AbortController();
    historyController.current = controller;
    setHistoryLoading(true);
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat/${encodeURIComponent(nextId)}`, { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(errorReason(response.status));
      const loaded = parseDocumentConversation(await response.json(), documentId, nextId, pageCount);
      if (!loaded) throw new Error("response");
      if (!controller.signal.aborted && requestId === historyRequestId.current) setMessages(loaded);
    } catch (error) {
      if (!controller.signal.aborted && requestId === historyRequestId.current) setHistoryError(chatErrorMessage(errorCode(error)));
    } finally {
      if (requestId === historyRequestId.current) setHistoryLoading(false);
    }
  }

  function retryConversationHistory() {
    if (!conversationId || historyLoading) return;
    void selectConversation(conversationId);
  }

  async function sendRequest(request: PendingRequest) {
    if (!capabilities?.enabled || sendState !== "idle") return;
    sendController.current?.abort();
    const controller = new AbortController();
    sendController.current = controller;
    setChatError("");
    setRetryRequest(null);
    setRetryTask(null);
    setStreamDraft("");
    setStreamOmittedCitations(0);
    setTaskStatusText("");
    setSendState("sending");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat`, {
        method: "POST",
        cache: "no-store",
        headers: {
          Accept: capabilities.streaming ? "application/json, text/event-stream" : "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": request.clientRequestId,
        },
        body: JSON.stringify({ message: request.message, ...(request.conversationId ? { conversationId: request.conversationId } : {}), clientRequestId: request.clientRequestId }),
        signal: controller.signal,
      });

      const contentType = response.headers?.get("content-type") ?? "";
      if (!response.ok) throw new Error(errorReason(response.status));
      if (contentType.includes("text/event-stream")) {
        if (!capabilities.streaming || response.status !== 200) throw new Error("response");
        setSendState("streaming");
        const streamed = await readEventStream(response, documentId, pageCount, request.conversationId, (text) => setStreamDraft((current) => current + text));
        setStreamOmittedCitations(streamed.omittedCitations);
        setConversationId(streamed.conversationId);
        setMessages((current) => [...current, { id: streamed.messageId, role: "assistant", content: streamed.content, citations: streamed.citations, omittedCitations: streamed.omittedCitations }]);
        setStreamDraft("");
        setSendState("idle");
        setRetryRequest(null);
        if (capabilities.history) void fetchConversationSummaries(documentId).then((items) => { if (items) setConversations(items); });
        return;
      }

      if (response.status === 202) {
        const dataResponse: unknown = await response.json();
        const task = parseDocumentChatTask(dataResponse, documentId, isRecord(dataResponse) && isRecord(dataResponse.data) && typeof dataResponse.data.taskId === "string" ? dataResponse.data.taskId : "", pageCount);
        if (!task || (request.conversationId && task.conversationId !== request.conversationId) || (task.status !== "queued" && task.status !== "running")) throw new Error("response");
        const requestWithConversation = { ...request, conversationId: task.conversationId };
        setTaskStatusError("");
        setConversationId(task.conversationId);
        setActiveTask({ taskId: task.taskId, request: requestWithConversation, status: task.status });
        setSendState(task.status);
        setTaskStatusText(task.status === "queued" ? "The document chat service queued this response." : "The document chat service is preparing this response.");
        return;
      }

      if (response.status !== 200) throw new Error("response");
      const answer = parseDocumentChatAnswer(await response.json(), documentId, pageCount);
      if (!answer || (request.conversationId && answer.conversationId !== request.conversationId)) throw new Error("response");
      setConversationId(answer.conversationId);
      setMessages((current) => [...current, { id: answer.message.id, role: "assistant", content: answer.message.content, citations: answer.message.citations, omittedCitations: answer.message.omittedCitations }]);
      setSendState("idle");
      setRetryRequest(null);
      if (capabilities.history) void fetchConversationSummaries(documentId).then((items) => { if (items) setConversations(items); });
    } catch (error) {
      if (controller.signal.aborted) return;
      setSendState("idle");
      setStreamDraft("");
      setChatError(chatErrorMessage(errorCode(error)));
      setRetryRequest(request);
    }
  }

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || message.length > 4000 || !capabilities?.enabled || sendState !== "idle" || activeTask) return;
    const request: PendingRequest = {
      message,
      clientRequestId: generateRequestId(),
      conversationId,
      localMessageId: `local-${generateRequestId()}`,
    };
    setMessages((current) => [...current, { id: request.localMessageId, role: "user", content: message, citations: [], omittedCitations: 0 }]);
    setDraft("");
    void sendRequest(request);
  }

  async function retryFailedTask() {
    if (!retryTask || !capabilities?.enabled) return;
    setChatError("");
    setRetryTask(null);
    setSendState("sending");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/chat/tasks/${encodeURIComponent(retryTask.taskId)}/retry`, {
        method: "POST",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": retryTask.request.clientRequestId },
        body: JSON.stringify({ clientRequestId: retryTask.request.clientRequestId }),
      });
      if (!response.ok) throw new Error(errorReason(response.status));
      if (response.status !== 202) throw new Error("response");
      const raw: unknown = await response.json();
      const taskId = isRecord(raw) && isRecord(raw.data) && typeof raw.data.taskId === "string" ? raw.data.taskId : "";
      const task = parseDocumentChatTask(raw, documentId, taskId, pageCount);
      if (!task || task.conversationId !== retryTask.request.conversationId || (task.status !== "queued" && task.status !== "running")) throw new Error("response");
      setTaskStatusError("");
      setActiveTask({ taskId: task.taskId, request: { ...retryTask.request, conversationId: task.conversationId }, status: task.status });
      setSendState(task.status);
      setTaskStatusText(task.status === "queued" ? "The document chat service queued this response." : "The document chat service is preparing this response.");
    } catch (error) {
      setSendState("idle");
      setChatError(chatErrorMessage(errorCode(error)));
      setRetryRequest(retryTask.request);
    }
  }

  function retryTaskStatus() {
    if (!activeTask || sendState !== "idle") return;
    setTaskStatusError("");
    setSendState(activeTask.status);
    setTaskStatusText(activeTask.status === "queued" ? "Checking the queued document response..." : "Checking the document response...");
    setTaskStatusRefresh((value) => value + 1);
  }

  const busy = sendState !== "idle" || historyLoading || activeTask !== null;

  return <section aria-labelledby="document-chat-title" className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6">
    <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Selected document context</p><h2 id="document-chat-title" className="mt-1 flex items-center gap-2 font-editorial text-2xl tracking-tight"><MessageCircle aria-hidden="true" className="size-5 text-primary" />Ask this document</h2><p className="mt-2 break-words rounded-md border border-border bg-muted/30 px-3 py-2 text-sm font-medium">{documentName}</p><p className="mt-2 max-w-reading text-xs leading-relaxed text-muted-foreground">Questions are sent in this document&apos;s context. Check answers against the returned pages.</p></div>
       {capabilities?.enabled && capabilities.history && <label className="w-full space-y-1 sm:max-w-xs"><span className="text-xs font-medium">Conversation history</span><select aria-label="Conversation history" value={conversationId ?? ""} disabled={busy} onChange={(event) => void selectConversation(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">New conversation</option>{conversations.map((conversation) => <option key={conversation.id} value={conversation.id}>{conversation.title} · {formatDiscoverDate(conversation.updatedAt)}</option>)}</select></label>}
    </div>

    {capabilityStatus === "loading" && <p role="status" className="py-8 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Checking document chat capabilities...</p>}
    {capabilityStatus === "error" && <div role="alert" className="mt-4 rounded-md border border-border bg-muted/30 p-4 text-sm"><p>{capabilityError}</p><p className="mt-1 text-xs text-muted-foreground">Required API: GET /api/v1/documents/{documentId}/chat.</p><Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setCapabilityRefresh((value) => value + 1)}>Retry capabilities</Button></div>}
    {capabilityStatus === "ready" && capabilities && !capabilities.enabled && <p role="status" className="mt-4 rounded-md border border-border bg-muted/30 p-4 text-sm text-muted-foreground">{capabilities.disabledReason ?? "Document chat is not enabled for this document."}</p>}

    {capabilityStatus === "ready" && capabilities?.enabled && <>
      {capabilities.history && <div className="mt-3 flex justify-end"><Button type="button" variant="ghost" size="sm" disabled={!conversationId || busy} onClick={() => void selectConversation("")}><Plus aria-hidden="true" />New conversation</Button></div>}
      {historyError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p>{historyError}</p><Button type="button" variant="outline" size="sm" className="mt-2" disabled={historyLoading} onClick={retryConversationHistory}><RotateCcw aria-hidden="true" />Retry conversation history</Button></div>}
      <div role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text" tabIndex={0} className="mt-3 max-h-[60vh] min-h-52 space-y-4 overflow-y-auto rounded-lg bg-muted/25 p-3 sm:p-5">
        {messages.length === 0 && !historyLoading && !historyError && <div className="flex min-h-40 flex-col items-center justify-center text-center"><MessageCircle aria-hidden="true" className="size-6 text-muted-foreground" /><p className="mt-3 text-sm font-medium">Start with a question about this document</p><p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">Responses and page references appear here when returned by the document service.</p></div>}
        {historyLoading && <p role="status" className="py-6 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading conversation history...</p>}
        {messages.map((message) => <article key={message.id} className={`w-fit min-w-0 max-w-[92%] rounded-lg p-3 sm:max-w-[82%] sm:p-4 ${message.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "mr-auto border border-border bg-card"}`}>
           <p className={`mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] ${message.role === "user" ? "text-primary-foreground" : "text-primary"}`}>{message.role === "user" ? "You" : "Document assistant"}</p>
           <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.content}</p>
           {message.role === "assistant" && message.citations.length === 0 && <p role="note" className="mt-3 border-t border-border pt-2 text-xs leading-relaxed text-muted-foreground">No usable page citations were returned. Verify claims against the document.</p>}
           {message.role === "assistant" && (message.citations.length > 0 || message.omittedCitations > 0) && <div className="mt-3 min-w-0 border-t border-border pt-3">{message.citations.length > 0 && <><p className="text-xs font-medium text-muted-foreground">Returned document sources · opens page, not a highlighted passage</p><ul className="mt-2 space-y-2">{message.citations.map((citation, index) => <li key={`${message.id}-${citation.pageNumber}-${index}`} className="min-w-0 rounded-md border border-border bg-muted/20 p-3"><Button type="button" variant="outline" size="sm" className="h-auto min-h-8 max-w-full justify-start whitespace-normal break-words text-left leading-snug" aria-label={`Open page ${citation.pageNumber} in this document`} onClick={() => onCitation(citation.pageNumber)}>Open page {citation.pageNumber}</Button>{citation.pageReference && <p className="mt-2 break-words text-xs text-muted-foreground">Service reference: {citation.pageReference}</p>}{citation.excerpt && <blockquote className="mt-2 max-w-prose break-words border-l-2 border-primary/30 pl-3 text-xs leading-relaxed text-muted-foreground">{citation.excerpt}</blockquote>}</li>)}</ul></>}{message.omittedCitations > 0 && <p role="note" className="mt-2 text-xs text-muted-foreground">Some citations were omitted because they did not identify this document and a valid page.</p>}</div>}
        </article>)}
        {sendState === "streaming" && streamDraft && <article aria-label="Streaming assistant response" className="mr-auto max-w-[92%] rounded-lg border border-border bg-card p-3 sm:max-w-[82%] sm:p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">Streaming document response</p><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{streamDraft}</p></article>}
        {sendState === "streaming" && !streamDraft && <p role="status" className="text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />The document service is generating an answer...</p>}
        {streamOmittedCitations > 0 && sendState === "streaming" && <p role="note" className="text-xs text-muted-foreground">Some citations were omitted because they did not resolve to this document and a valid page.</p>}
      </div>

      {taskStatusText && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{taskStatusText}</p>}
      {taskStatusError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p>{taskStatusError}</p><Button type="button" variant="outline" size="sm" className="mt-2" disabled={sendState !== "idle"} onClick={retryTaskStatus}><RotateCcw aria-hidden="true" />Retry status check</Button></div>}
      {chatError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p>{chatError}</p>{retryRequest && <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => void sendRequest(retryRequest)}><RotateCcw aria-hidden="true" />Retry message</Button>}{retryTask && <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => void retryFailedTask()}><RotateCcw aria-hidden="true" />Retry answer</Button>}</div>}

      <form onSubmit={submitMessage} className="mt-4 space-y-2">
        <label htmlFor="document-chat-message" className="text-sm font-medium">Your question</label>
        <Textarea id="document-chat-message" value={draft} maxLength={4000} disabled={busy || Boolean(historyError)} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about the selected document..." className="min-h-24 resize-y" />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p className="min-w-0 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">Document context: {documentName}. <span className="tabular-nums">{draft.length.toLocaleString()} / 4,000</span></p><Button type="submit" disabled={busy || Boolean(historyError) || !draft.trim() || draft.trim().length > 4000}>{sendState !== "idle" || historyLoading ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}{sendState === "streaming" ? "Receiving answer..." : sendState === "queued" || sendState === "running" ? "Working..." : sendState === "sending" ? "Sending..." : "Send question"}</Button></div>
      </form>
    </>}
  </section>;
}
