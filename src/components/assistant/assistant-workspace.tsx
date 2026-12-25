"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Copy, FilePlus2, LoaderCircle, MessageSquare, Plus, RotateCcw, Search, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDiscoverDate, isRecord } from "@/lib/discover/contracts";
import { assistantConversationsUrl, assistantDocumentSearchUrl, parseAssistantCapabilities, parseAssistantCitations, parseAssistantConversation, parseAssistantConversationList, parseAssistantFollowUps, parseAssistantMessageResult, parseAssistantTask, type AssistantCapabilities, type AssistantCitation, type AssistantContextRef, type AssistantContextType, type AssistantConversationSummary, type AssistantMessage, type AssistantTask } from "@/lib/assistant/contracts";
import { parseDocumentList, type DocumentItem } from "@/lib/documents/contracts";

type SendStatus = "idle" | "sending" | "streaming" | "queued" | "running";
type PendingMessage = { content: string; clientRequestId: string; conversationId: string; localMessageId: string; contextType: AssistantContextType; contextRefs: AssistantContextRef[] };
type StreamResult = { messageId: string; content: string; citations: AssistantCitation[]; followUpPrompts: string[] };
type ActiveTask = { task: AssistantTask; request: PendingMessage };

function statusReason(status: number) {
  if (status === 401) return "session";
  if (status === 403 || status === 404) return "unavailable";
  if (status === 413 || status === 422) return "invalid";
  if (status === 429) return "quota";
  return "request";
}

function assistantError(reason: string) {
  if (reason === "session") return "Your session could not be verified. Sign in again to access your conversations.";
  if (reason === "unavailable") return "The assistant or requested conversation is unavailable, or you do not have permission to access it.";
  if (reason === "invalid") return "The assistant rejected the message because it is invalid or exceeds the configured limit.";
  if (reason === "quota") return "The assistant service rejected this request because the account quota is unavailable or exceeded.";
  if (reason === "response") return "The assistant service returned an incomplete or invalid response. No unsupported answer or citation was shown.";
  return "The assistant request failed. Your conversation remains available for retry.";
}

function assistantTaskStatusError(reason: string) {
  if (reason === "session") return "Your session expired before the assistant task status could be checked. Sign in, then retry the status check.";
  if (reason === "unavailable") return "The assistant task status is unavailable or access was denied. Its final state is unknown.";
  if (reason === "response") return "The assistant returned an unreadable task status. Its final state is unknown.";
  return "The assistant service could not be reached. The response may still be processing; retry the status check.";
}

function errorCode(error: unknown) {
  return error instanceof Error ? error.message : "request";
}

function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function citationHref(citation: AssistantCitation) {
  const id = encodeURIComponent(citation.resourceId);
  if (citation.resourceType === "article") return `/app/articles/${id}`;
  if (citation.resourceType === "document") return `/app/documents/${id}${citation.pageNumber && citation.pageNumber <= 10_000 ? `?page=${citation.pageNumber}` : ""}`;
  if (citation.resourceType === "topic") return `/app/topics/${id}`;
  return `/app/research?taskId=${id}`;
}

async function readAssistantStream(response: Response, conversationId: string, onDelta: (text: string) => void, onCitations: (citations: AssistantCitation[]) => void, onFollowUps: (prompts: string[]) => void): Promise<StreamResult> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("response");
  const decoder = new TextDecoder();
  let buffer = "";
  let messageId = "";
  let content = "";
  let citations: AssistantCitation[] = [];
  let followUpPrompts: string[] = [];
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
    if (eventName === "delta") {
      if (typeof data.text !== "string") throw new Error("response");
      content += data.text;
      onDelta(data.text);
    } else if (eventName === "citations") {
      const parsed = parseAssistantCitations(data.citations);
      if (!parsed) throw new Error("response");
      citations = parsed;
      onCitations(citations);
    } else if (eventName === "followups") {
      const parsed = parseAssistantFollowUps(data.prompts);
      if (!parsed) throw new Error("response");
      followUpPrompts = parsed;
      onFollowUps(followUpPrompts);
    } else if (eventName === "done") {
      if (data.conversationId !== conversationId || typeof data.messageId !== "string" || !data.messageId) throw new Error("response");
      if (Array.isArray(data.citations)) {
        const parsed = parseAssistantCitations(data.citations);
        if (!parsed) throw new Error("response");
        citations = parsed;
        onCitations(citations);
      }
      if (Array.isArray(data.followUpPrompts)) {
        const parsed = parseAssistantFollowUps(data.followUpPrompts);
        if (!parsed) throw new Error("response");
        followUpPrompts = parsed;
        onFollowUps(followUpPrompts);
      }
      messageId = data.messageId;
      completed = true;
    } else if (eventName === "error") {
      throw new Error(typeof data.code === "string" ? data.code : "request");
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) handleFrame(frame);
      if (done) break;
    }
    if (buffer.trim()) handleFrame(buffer);
  } finally {
    reader.releaseLock();
  }
  if (!completed || !messageId || !content.trim()) throw new Error("response");
  return { messageId, content, citations, followUpPrompts };
}

function userContextRefs(documents: DocumentItem[], refs: AssistantContextRef[]) {
  const byId = new Map(documents.map((document) => [document.id, document]));
  return refs.map((ref) => ref.type === "document" && byId.has(ref.id) ? { ...ref, title: byId.get(ref.id)?.name ?? ref.title } : ref);
}

export function AssistantWorkspace() {
  const [capabilities, setCapabilities] = useState<AssistantCapabilities | null>(null);
  const [capabilityStatus, setCapabilityStatus] = useState<"loading" | "ready" | "error">("loading");
  const [capabilityError, setCapabilityError] = useState("");
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [conversationQuery, setConversationQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [conversationCursor, setConversationCursor] = useState<string | null>(null);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "error">("loading");
  const [listError, setListError] = useState("");
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyRetryKey, setHistoryRetryKey] = useState(0);
  const [conversationTitle, setConversationTitle] = useState("");
  const [conversationStatus, setConversationStatus] = useState<"empty" | "loading" | "ready" | "error">("empty");
  const [conversationError, setConversationError] = useState("");
  const [contextType, setContextType] = useState<AssistantContextType>("general");
  const [contextRefs, setContextRefs] = useState<AssistantContextRef[]>([]);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [draftPromptError, setDraftPromptError] = useState("");
  const [sendStatus, setSendStatus] = useState<SendStatus>("idle");
  const [streamDraft, setStreamDraft] = useState("");
  const [streamCitations, setStreamCitations] = useState<AssistantCitation[]>([]);
  const [streamFollowUps, setStreamFollowUps] = useState<string[]>([]);
  const [taskStatusText, setTaskStatusText] = useState("");
  const [activeTask, setActiveTask] = useState<ActiveTask | null>(null);
  const [taskCancelable, setTaskCancelable] = useState(false);
  const [taskStatusError, setTaskStatusError] = useState("");
  const [taskStatusRefresh, setTaskStatusRefresh] = useState(0);
  const [retryTask, setRetryTask] = useState<ActiveTask | null>(null);
  const [chatError, setChatError] = useState("");
  const [retryRequest, setRetryRequest] = useState<PendingMessage | null>(null);
  const [newConversationBusy, setNewConversationBusy] = useState(false);
  const [cancellingTask, setCancellingTask] = useState(false);
  const [newConversationError, setNewConversationError] = useState("");
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [documentQuery, setDocumentQuery] = useState("");
  const [appliedDocumentQuery, setAppliedDocumentQuery] = useState("");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [documentStatus, setDocumentStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [documentError, setDocumentError] = useState("");
  const [documentSearchKey, setDocumentSearchKey] = useState(0);
  const sendController = useRef<AbortController | null>(null);
  const historyRequestId = useRef(0);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setCapabilityStatus("loading");
    void fetch("/api/v1/assistant/capabilities", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(statusReason(response.status));
        const result = parseAssistantCapabilities(await response.json());
        if (!result) throw new Error("response");
        setCapabilities(result);
        setContextType(result.contexts.some((context) => context.type === "general") ? "general" : result.contexts[0].type);
        setCapabilityStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setCapabilityError(assistantError(errorCode(error)));
        setCapabilityStatus("error");
      });
    return () => {
      controller.abort();
      sendController.current?.abort();
      historyRequestId.current += 1;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setListStatus("loading");
    setListError("");
    void fetch(assistantConversationsUrl(appliedQuery, null), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(statusReason(response.status));
        const result = parseAssistantConversationList(await response.json());
        if (!result) throw new Error("response");
        setConversations(result.conversations);
        setConversationCursor(result.nextCursor);
        setListStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setListError(assistantError(errorCode(error)));
        setListStatus("error");
      });
    return () => controller.abort();
  }, [appliedQuery, listRefreshKey]);

  useEffect(() => {
    if (!conversationId) {
      setConversationStatus("empty");
      setConversationTitle("");
      setMessages([]);
      setContextRefs([]);
      return;
    }
    const controller = new AbortController();
    const requestNumber = ++historyRequestId.current;
    setConversationStatus("loading");
    setConversationError("");
    setMessages([]);
    void fetch(`/api/v1/assistant/conversations/${encodeURIComponent(conversationId)}`, { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(statusReason(response.status));
        const result = parseAssistantConversation(await response.json(), conversationId);
        if (!result) throw new Error("response");
        if (controller.signal.aborted || requestNumber !== historyRequestId.current) return;
        setConversationTitle(result.title);
        setContextType(result.contextType);
        setContextRefs(result.contextRefs);
        setMessages(result.messages);
        setConversationStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted || requestNumber !== historyRequestId.current) return;
        setConversationError(assistantError(errorCode(error)));
        setConversationStatus("error");
      });
    return () => controller.abort();
  }, [conversationId, historyRetryKey]);

  useEffect(() => {
    if (!activeTask) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const poll = async () => {
      controller = new AbortController();
      try {
        const params = new URLSearchParams({ conversationId: activeTask.task.conversationId });
        const response = await fetch(`/api/v1/assistant/tasks/${encodeURIComponent(activeTask.task.taskId)}?${params.toString()}`, { headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(statusReason(response.status));
        const task = parseAssistantTask(await response.json(), activeTask.task.conversationId, activeTask.task.taskId);
        if (!task) throw new Error("response");
        if (stopped) return;
        if (task.status === "queued" || task.status === "running") {
          setTaskCancelable(task.cancel);
          setTaskStatusError("");
          setSendStatus(task.status);
          setTaskStatusText(task.status === "queued" ? "The assistant service queued this response." : "The assistant service is preparing this response.");
          timer = setTimeout(() => void poll(), 2000);
        } else if (task.status === "completed" && task.message) {
          setTaskCancelable(false);
          setMessages((current) => [...current, task.message as AssistantMessage]);
          setActiveTask(null);
          setTaskStatusError("");
          setSendStatus("idle");
          setTaskStatusText("");
          setChatError("");
          setRetryTask(null);
          setRetryRequest(null);
          setListRefreshKey((value) => value + 1);
        } else {
          setTaskCancelable(false);
          setActiveTask(null);
          setTaskStatusError("");
          setSendStatus("idle");
          setTaskStatusText("");
          setChatError(task.status === "cancelled" ? "The assistant service reports that this response was cancelled." : task.failureMessage ?? "The assistant service reported that this response failed.");
          setRetryTask(task.retry ? { task, request: activeTask.request } : null);
        }
      } catch (error) {
        if (stopped || controller?.signal.aborted) return;
        setTaskStatusError(assistantTaskStatusError(errorCode(error)));
        setSendStatus("idle");
        setTaskStatusText("");
      }
    };
    void poll();
    return () => {
      stopped = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
    };
  }, [activeTask, taskStatusRefresh]);

  useEffect(() => {
    if (!attachmentOpen) return;
    const controller = new AbortController();
    setDocumentStatus("loading");
    setDocumentError("");
    void fetch(assistantDocumentSearchUrl(appliedDocumentQuery), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(statusReason(response.status));
        const result = parseDocumentList(await response.json());
        if (!result) throw new Error("response");
        setDocuments(result.items.filter((document) => document.status === "ready"));
        setDocumentStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setDocumentError(assistantError(errorCode(error)));
        setDocumentStatus("error");
      });
    return () => controller.abort();
  }, [attachmentOpen, appliedDocumentQuery, documentSearchKey]);

  async function loadMoreConversations() {
    if (!conversationCursor || loadingMoreConversations) return;
    setLoadingMoreConversations(true);
    try {
      const response = await fetch(assistantConversationsUrl(appliedQuery, conversationCursor), { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(statusReason(response.status));
      const result = parseAssistantConversationList(await response.json());
      if (!result) throw new Error("response");
      setConversations((current) => [...current, ...result.conversations]);
      setConversationCursor(result.nextCursor);
    } catch (error) {
      setListError(assistantError(errorCode(error)));
    } finally {
      setLoadingMoreConversations(false);
    }
  }

  async function createConversation() {
    if (!capabilities?.enabled || newConversationBusy || sendStatus !== "idle") return;
    setNewConversationBusy(true);
    setNewConversationError("");
    const refs = contextRefs;
    try {
      const response = await fetch("/api/v1/assistant/conversations", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": requestId() },
        body: JSON.stringify({ contextType, ...(refs.length ? { contextRefs: refs } : {}) }),
      });
      if (!response.ok) throw new Error(statusReason(response.status));
      if (response.status !== 201) throw new Error("response");
      const created = parseAssistantConversation(await response.json());
      if (!created || created.messages.length !== 0) throw new Error("response");
      setConversations((current) => [{ id: created.id, title: created.title, updatedAt: created.updatedAt }, ...current.filter((item) => item.id !== created.id)]);
      setContextRefs(refs);
      setRetryRequest(null);
      setRetryTask(null);
      setChatError("");
      setDraftPromptError("");
      setMessageDraft(messageDrafts[created.id] ?? "");
      setConversationId(created.id);
      setConversationTitle(created.title);
      setConversationStatus("loading");
      setListRefreshKey((value) => value + 1);
    } catch (error) {
      setNewConversationError(assistantError(errorCode(error)));
    } finally {
      setNewConversationBusy(false);
    }
  }

  async function copyResponse(message: AssistantMessage) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard");
      await navigator.clipboard.writeText(message.content);
      setCopyStatus(message.id);
    } catch {
      setCopyStatus("error");
    }
  }

  async function sendRequest(request: PendingMessage) {
    if (!capabilities?.enabled || sendStatus !== "idle" || activeTask) return;
    sendController.current?.abort();
    const controller = new AbortController();
    sendController.current = controller;
    setChatError("");
    setTaskStatusError("");
    setRetryRequest(null);
    setRetryTask(null);
    setStreamDraft("");
    setStreamCitations([]);
    setStreamFollowUps([]);
    setSendStatus("sending");
    try {
      const response = await fetch(`/api/v1/assistant/conversations/${encodeURIComponent(request.conversationId)}/messages`, {
        method: "POST",
        headers: { Accept: capabilities.streaming ? "application/json, text/event-stream" : "application/json", "Content-Type": "application/json", "Idempotency-Key": request.clientRequestId },
        body: JSON.stringify({ content: request.content, contextType: request.contextType, contextRefs: request.contextRefs, clientRequestId: request.clientRequestId }),
        signal: controller.signal,
      });
      const contentType = response.headers?.get("content-type") ?? "";
      if (!response.ok) throw new Error(statusReason(response.status));
      if (contentType.includes("text/event-stream")) {
        if (!capabilities.streaming || response.status !== 200) throw new Error("response");
        setSendStatus("streaming");
        const result = await readAssistantStream(response, request.conversationId, (text) => setStreamDraft((current) => current + text), setStreamCitations, setStreamFollowUps);
        setMessages((current) => [...current, { id: result.messageId, role: "assistant", content: result.content, citations: result.citations, followUpPrompts: result.followUpPrompts }]);
      } else {
        if (response.status !== 200 && response.status !== 202) throw new Error("response");
        const payload: unknown = await response.json();
        if (response.status === 202) {
          const taskId = isRecord(payload) && isRecord(payload.data) && typeof payload.data.taskId === "string" ? payload.data.taskId : "";
          const task = parseAssistantTask(payload, request.conversationId, taskId);
          if (!task || (task.status !== "queued" && task.status !== "running")) throw new Error("response");
          setTaskStatusError("");
          setTaskCancelable(false);
          setActiveTask({ task, request });
          setSendStatus(task.status);
          setTaskStatusText(task.status === "queued" ? "The assistant service queued this response." : "The assistant service is preparing this response.");
          return;
        }
        const message = parseAssistantMessageResult(payload, request.conversationId);
        if (!message) throw new Error("response");
        setMessages((current) => [...current, message]);
      }
      setSendStatus("idle");
      setStreamDraft("");
      setRetryRequest(null);
      setConversationStatus("ready");
      setListRefreshKey((value) => value + 1);
    } catch (error) {
      if (controller.signal.aborted) return;
      setSendStatus("idle");
      setStreamDraft("");
      setChatError(assistantError(errorCode(error)));
      setRetryRequest(request);
    }
  }

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = messageDraft.trim();
    if (!content || content.length > 4000 || !conversationId || conversationStatus !== "ready" || sendStatus !== "idle" || !capabilities?.enabled) return;
    const request: PendingMessage = { content, clientRequestId: requestId(), conversationId, localMessageId: `local-${requestId()}`, contextType, contextRefs: userContextRefs(documents, contextRefs) };
    setMessages((current) => [...current, { id: request.localMessageId, role: "user", content, citations: [], followUpPrompts: [] }]);
    updateMessageDraft("");
    if (composerRef.current) composerRef.current.style.height = "auto";
    void sendRequest(request);
  }

  function retryTaskStatus() {
    if (!activeTask || sendStatus !== "idle") return;
    setTaskStatusError("");
    setSendStatus(activeTask.task.status === "queued" ? "queued" : "running");
    setTaskStatusText(activeTask.task.status === "queued" ? "Checking the queued assistant response..." : "Checking the assistant response...");
    setTaskStatusRefresh((value) => value + 1);
  }

  async function cancelActiveTask() {
    if (!activeTask || !taskCancelable || cancellingTask) return;
    setCancellingTask(true);
    setTaskStatusError("");
    try {
      const response = await fetch(`/api/v1/assistant/tasks/${encodeURIComponent(activeTask.task.taskId)}/cancel`, {
        method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "user_requested", conversationId: activeTask.task.conversationId }),
      });
      if (!response.ok) throw new Error(statusReason(response.status));
      const task = parseAssistantTask(await response.json(), activeTask.task.conversationId, activeTask.task.taskId);
      if (!task) throw new Error("response");
      setTaskCancelable(task.cancel);
      setActiveTask({ task, request: activeTask.request });
    } catch (error) {
      setTaskStatusError(assistantTaskStatusError(errorCode(error)));
    } finally {
      setCancellingTask(false);
    }
  }

  function updateMessageDraft(value: string) {
    setDraftPromptError("");
    setMessageDraft(value);
    if (conversationId) setMessageDrafts((current) => ({ ...current, [conversationId]: value }));
  }

  function appendPromptToDraft(prompt: string) {
    const nextDraft = messageDraft.trim() ? `${messageDraft.trimEnd()}\n${prompt}` : prompt;
    if (nextDraft.length > 4000) {
      setDraftPromptError("This prompt would exceed the 4,000 character message limit. Shorten your draft first.");
      composerRef.current?.focus();
      return;
    }
    updateMessageDraft(nextDraft);
    composerRef.current?.focus();
  }

  async function retryFailedTask() {
    if (!retryTask || !capabilities?.enabled || busy) return;
    setChatError("");
    setRetryTask(null);
    setSendStatus("sending");
    try {
      const response = await fetch(`/api/v1/assistant/tasks/${encodeURIComponent(retryTask.task.taskId)}/retry`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": retryTask.request.clientRequestId },
        body: JSON.stringify({ clientRequestId: retryTask.request.clientRequestId }),
      });
      if (!response.ok) throw new Error(statusReason(response.status));
      if (response.status !== 202) throw new Error("response");
      const raw: unknown = await response.json();
      const taskId = isRecord(raw) && isRecord(raw.data) && typeof raw.data.taskId === "string" ? raw.data.taskId : "";
      const task = parseAssistantTask(raw, retryTask.request.conversationId, taskId);
      if (!task || (task.status !== "queued" && task.status !== "running")) throw new Error("response");
      setTaskCancelable(false);
      setActiveTask({ task, request: retryTask.request });
      setSendStatus(task.status);
      setTaskStatusText(task.status === "queued" ? "The assistant service queued this response." : "The assistant service is preparing this response.");
    } catch (error) {
      setSendStatus("idle");
      setChatError(assistantError(errorCode(error)));
      setRetryTask(retryTask);
    }
  }

  function handleConversationSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQuery(conversationQuery.trim());
  }

  function openConversation(nextId: string) {
    if (busy || nextId === conversationId) return;
    setRetryRequest(null);
    setRetryTask(null);
    setChatError("");
    setDraftPromptError("");
    setMessageDraft(messageDrafts[nextId] ?? "");
    setConversationId(nextId);
  }

  function setDocumentSelected(document: DocumentItem, selected: boolean) {
    setSelectedDocumentIds((current) => selected
      ? current.includes(document.id) ? current : [...current, document.id]
      : current.filter((id) => id !== document.id));
  }

  function applyAttachments() {
    const refs = documents.filter((document) => selectedDocumentIds.includes(document.id)).map((document) => ({ type: "document" as const, id: document.id, title: document.name }));
    const visibleDocumentIds = new Set(documents.map((document) => document.id));
    setContextRefs((current) => [...current.filter((ref) => ref.type !== "document" || !visibleDocumentIds.has(ref.id)), ...refs]);
    setAttachmentOpen(false);
  }

  function removeContextRef(ref: AssistantContextRef) {
    setContextRefs((current) => current.filter((item) => item.type !== ref.type || item.id !== ref.id));
  }

  const busy = sendStatus !== "idle" || newConversationBusy || activeTask !== null;
  const messageCount = messages.length;

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <header className="mb-6 flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Intelligence · Your conversations</p><h1 className="font-editorial text-3xl leading-tight tracking-tight sm:text-4xl">AI Assistant</h1><p className="mt-2 max-w-reading text-sm leading-relaxed text-muted-foreground">Ask across explicit contexts when the assistant service is available.</p></div><Button type="button" onClick={() => void createConversation()} disabled={!capabilities?.enabled || busy}><Plus aria-hidden="true" />{newConversationBusy ? "Creating..." : "New conversation"}</Button></header>

    {capabilityStatus === "loading" && <p role="status" className="rounded-lg border border-border px-4 py-10 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Checking assistant availability...</p>}
    {capabilityStatus === "error" && <div role="alert" className="rounded-lg border border-border px-4 py-8 text-center"><p className="text-sm">{capabilityError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/assistant/capabilities. Provider credentials are never requested by this client.</p></div>}
    {capabilityStatus === "ready" && capabilities && !capabilities.enabled && <p role="status" className="rounded-lg border border-border px-4 py-8 text-center text-sm text-muted-foreground">The assistant is not enabled for this account. No generated responses are displayed.</p>}

    {capabilityStatus === "ready" && capabilities?.enabled && <>
      {newConversationError && <p role="alert" className="mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{newConversationError}</p>}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside aria-label="Conversation history" className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-lg">Conversations</h2><Button type="button" variant="outline" size="sm" aria-label="Start a new conversation" onClick={() => void createConversation()} disabled={busy}><Plus aria-hidden="true" />New</Button></div>
        <form onSubmit={handleConversationSearch} className="mt-3 flex gap-2"><label htmlFor="conversation-search" className="sr-only">Search conversations</label><Input id="conversation-search" type="search" maxLength={200} value={conversationQuery} onChange={(event) => setConversationQuery(event.target.value)} placeholder="Search history" /><Button type="submit" variant="outline" size="icon" aria-label="Search history" disabled={listStatus === "loading"}><Search aria-hidden="true" /></Button></form>
        {listStatus === "loading" && <p role="status" className="py-5 text-center text-xs text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-1 inline size-3 animate-spin" />Loading history...</p>}
        {listStatus === "error" && <div role="alert" className="mt-3 space-y-2 text-xs text-destructive"><p>{listError}</p><Button type="button" variant="outline" size="sm" onClick={() => setListRefreshKey((value) => value + 1)}>Retry conversation history</Button></div>}
        {listStatus === "ready" && conversations.length === 0 && <p className="py-6 text-center text-xs leading-relaxed text-muted-foreground">No saved conversations match this search. Start a new conversation when ready.</p>}
        {conversations.length > 0 && <ul className="mt-3 max-h-[min(55vh,32rem)] space-y-1 overflow-y-auto">{conversations.map((conversation) => <li key={conversation.id}><button type="button" disabled={busy} aria-current={conversation.id === conversationId ? "true" : undefined} onClick={() => openConversation(conversation.id)} className={`w-full rounded-md border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${conversation.id === conversationId ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-muted/50"}`}><span className="block break-words text-sm font-medium">{conversation.title}</span><span className="mt-1 block text-[11px] text-muted-foreground">{formatDiscoverDate(conversation.updatedAt)}</span></button></li>)}</ul>}
        {conversationCursor && <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" onClick={() => void loadMoreConversations()} disabled={loadingMoreConversations}>{loadingMoreConversations && <LoaderCircle aria-hidden="true" className="animate-spin" />}Load more conversations</Button>}
        {listError && listStatus !== "error" && <p role="alert" className="mt-2 text-xs text-destructive">{listError}</p>}
      </aside>

      <section aria-label="Assistant conversation" className="flex min-h-[65vh] min-w-0 flex-col rounded-xl border border-border bg-card p-3 sm:p-5">
        {!conversationId && <div className="flex flex-1 flex-col justify-center gap-5"><div className="mx-auto w-full max-w-2xl rounded-lg border border-border bg-muted/20 p-3 sm:p-4"><div className="grid gap-3 sm:grid-cols-[minmax(10rem,0.5fr)_minmax(0,1fr)]"><label className="space-y-1"><span className="text-xs font-medium">Context</span><select value={contextType} disabled={busy} onChange={(event) => setContextType(event.target.value as AssistantContextType)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{capabilities?.contexts.map((context) => <option key={context.type} value={context.type}>{context.label}</option>)}</select></label><div className="space-y-1"><span className="text-xs font-medium">Authorized document attachments</span><div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setDocumentQuery(""); setAppliedDocumentQuery(""); setDocumentSearchKey((value) => value + 1); setSelectedDocumentIds(contextRefs.filter((ref) => ref.type === "document").map((ref) => ref.id)); setAttachmentOpen(true); }}><FilePlus2 aria-hidden="true" />Attach documents</Button>{contextRefs.length === 0 && <span className="text-xs text-muted-foreground">No extra sources attached</span>}</div></div></div>{contextRefs.length > 0 && <ul aria-label="Selected context sources" className="mt-3 flex flex-wrap gap-2">{contextRefs.map((ref) => <li key={`${ref.type}-${ref.id}`} className="flex max-w-full items-center gap-1 rounded-full border border-border bg-background py-1 pl-3 pr-1 text-xs"><span className="max-w-56 truncate">{ref.title}</span><Button type="button" variant="ghost" size="icon" aria-label={`Remove ${ref.title} from context`} className="size-7" onClick={() => removeContextRef(ref)}><X aria-hidden="true" className="size-3.5" /></Button></li>)}</ul>}<p className="mt-2 text-xs leading-relaxed text-muted-foreground">Only this context and the sources you attach are sent to the server for authorization.</p></div><EmptyState icon={MessageSquare} title="Choose a conversation or start a new one" description="A reply is shown only after the authenticated assistant API returns it." action={<Button type="button" onClick={() => void createConversation()} disabled={newConversationBusy}><Plus aria-hidden="true" />New conversation</Button>} /></div>}
        {conversationId && <>
        <header className="border-b border-border pb-4"><h2 className="break-words font-editorial text-xl tracking-tight sm:text-2xl">{conversationTitle || conversations.find((item) => item.id === conversationId)?.title || "Conversation"}</h2><div className="mt-3 grid gap-3 sm:grid-cols-[minmax(10rem,0.5fr)_minmax(0,1fr)]"><label className="space-y-1"><span className="text-xs font-medium">Context</span><select value={contextType} disabled={busy || conversationStatus === "loading"} onChange={(event) => setContextType(event.target.value as AssistantContextType)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{capabilities?.contexts.map((context) => <option key={context.type} value={context.type}>{context.label}</option>)}</select></label><div className="space-y-1"><span className="text-xs font-medium">Authorized document attachments</span><div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={busy || conversationStatus === "loading"} onClick={() => { setDocumentQuery(""); setAppliedDocumentQuery(""); setDocumentSearchKey((value) => value + 1); setSelectedDocumentIds(contextRefs.filter((ref) => ref.type === "document").map((ref) => ref.id)); setAttachmentOpen(true); }}><FilePlus2 aria-hidden="true" />Attach documents</Button>{contextRefs.length === 0 && <span className="text-xs text-muted-foreground">No extra sources attached</span>}</div></div></div>
            {contextRefs.length > 0 && <ul aria-label="Selected context sources" className="mt-3 flex flex-wrap gap-2">{contextRefs.map((ref) => <li key={`${ref.type}-${ref.id}`} className="flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/30 py-1 pl-3 pr-1 text-xs"><span className="max-w-56 truncate">{ref.title}</span><Button type="button" variant="ghost" size="icon" aria-label={`Remove ${ref.title} from context`} className="size-7" disabled={busy} onClick={() => removeContextRef(ref)}><X aria-hidden="true" className="size-3.5" /></Button></li>)}</ul>}
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Context and attachments are sent to the server with each message. The server verifies ownership and access before retrieval.</p>
          </header>

          {conversationError && <p role="alert" className="mt-3 text-sm text-destructive">{conversationError}</p>}
          {conversationStatus === "loading" && <p role="status" className="py-8 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading authorized conversation history...</p>}
          {conversationStatus === "error" && <Button type="button" variant="outline" className="mt-3 self-start" onClick={() => setHistoryRetryKey((value) => value + 1)}>Retry conversation history</Button>}
          {conversationStatus === "ready" && <div role="log" aria-label="Assistant messages" aria-live="polite" aria-relevant="additions text" className="mt-4 min-h-64 flex-1 space-y-4 overflow-y-auto rounded-lg bg-muted/20 p-3 sm:p-5">
             {messageCount === 0 && sendStatus === "idle" && <div className="flex min-h-56 flex-col items-center justify-center px-2 py-6 text-center"><div className="flex size-12 items-center justify-center rounded-full border border-primary/20 bg-primary/5"><MessageSquare aria-hidden="true" className="size-5 text-primary" /></div><p className="mt-4 font-editorial text-xl">A clear question is a good start.</p><p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Choose a prompt to fill an empty draft or append to the current one, or write your own. Nothing is sent until you submit it, and only the selected context and attached sources are included.</p><div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2" aria-label="Question starters"><Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal text-left" disabled={busy} onClick={() => appendPromptToDraft("Summarize the key points in my selected sources.")}>Summarize selected sources</Button><Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal text-left" disabled={busy} onClick={() => appendPromptToDraft("What evidence supports the main claim?")}>Find supporting evidence</Button><Button type="button" variant="outline" size="sm" className="h-auto whitespace-normal text-left" disabled={busy} onClick={() => appendPromptToDraft("Compare the main arguments in my selected sources.")}>Compare arguments</Button></div></div>}
            {messages.map((message) => <article key={message.id} aria-label={message.role === "user" ? "Your message" : "Assistant response"} className={`w-fit max-w-[96%] rounded-xl p-3 sm:max-w-[82%] sm:p-4 ${message.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "mr-auto border border-border bg-card shadow-sm"}`}>
              <header className="mb-2 flex items-center justify-between gap-4"><p className={`text-[11px] font-semibold uppercase tracking-[0.1em] ${message.role === "user" ? "text-primary-foreground" : "text-primary"}`}>{message.role === "user" ? "You" : "Brintellio Assistant"}</p>{message.role === "assistant" && <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs" aria-label={copyStatus === message.id ? "Response copied" : "Copy response"} onClick={() => void copyResponse(message)}>{copyStatus === message.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copyStatus === message.id ? "Copied" : "Copy"}</Button>}</header>
              <p className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{message.content}</p>
              {message.role === "assistant" && message.citations.length > 0 && <section aria-label="Citations" className="mt-4 border-t border-border pt-3"><p className="text-xs font-semibold text-foreground">Sources <span className="font-normal text-muted-foreground">({message.citations.length})</span></p><ul className="mt-2 space-y-2">{message.citations.map((citation, index) => <li key={`${message.id}-${citation.resourceType}-${citation.resourceId}-${index}`} className="min-w-0 rounded-md border border-border bg-muted/20 p-3"><Link href={citationHref(citation)} className="break-words text-sm font-medium text-primary underline decoration-primary/30 underline-offset-2 [overflow-wrap:anywhere]">{citation.title}</Link><p className="mt-1 text-xs capitalize text-muted-foreground">{citation.resourceType}{citation.pageReference ? ` · ${citation.pageReference}` : citation.pageNumber ? ` · Page ${citation.pageNumber}` : citation.locator ? ` · ${citation.locator}` : ""}</p>{citation.excerpt && <blockquote className="mt-2 border-l-2 border-primary/30 pl-3 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{citation.excerpt}</blockquote>}</li>)}</ul></section>}
               {message.role === "assistant" && message.followUpPrompts.length > 0 && <div className="mt-4 border-t border-border pt-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">Continue exploring</p><div className="flex flex-wrap gap-2" aria-label="Suggested follow-up prompts">{message.followUpPrompts.map((prompt, index) => <Button key={`${message.id}-followup-${index}`} type="button" variant="outline" size="sm" className="h-auto max-w-full whitespace-normal text-left" disabled={busy} onClick={() => appendPromptToDraft(prompt)}>{prompt}</Button>)}</div></div>}
            </article>)}
            {sendStatus === "streaming" && <article aria-label="Streaming assistant response" className="mr-auto w-fit max-w-[96%] rounded-xl border border-border bg-card p-3 shadow-sm sm:max-w-[82%] sm:p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">Assistant response · streaming</p>{streamDraft && <p className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{streamDraft}</p>}{!streamDraft && <p role="status" className="text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Waiting for the assistant service...</p>}{streamCitations.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{streamCitations.length} source reference(s) received</p>}{streamFollowUps.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Follow-up suggestions will be available when the response completes.</p>}</article>}
          </div>}

          {taskStatusText && <div className="mt-3 flex flex-wrap items-center gap-3"><p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{taskStatusText}</p>{taskCancelable && <Button type="button" variant="outline" size="sm" disabled={cancellingTask} onClick={() => void cancelActiveTask()}>{cancellingTask ? "Cancelling..." : "Cancel response"}</Button>}</div>}
          {chatError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p>{chatError}</p>{retryRequest && <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => void sendRequest(retryRequest)}><RotateCcw aria-hidden="true" />Retry message</Button>}{retryTask && <Button type="button" variant="outline" size="sm" className="mt-2" disabled={busy} onClick={() => void retryFailedTask()}><RotateCcw aria-hidden="true" />Retry answer</Button>}</div>}
          {taskStatusError && <div role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p>{taskStatusError}</p><Button type="button" variant="outline" size="sm" className="mt-2" disabled={sendStatus !== "idle"} onClick={retryTaskStatus}><RotateCcw aria-hidden="true" />Retry status check</Button></div>}
          {copyStatus === "error" && <p role="status" className="mt-2 text-xs text-muted-foreground">Clipboard access is unavailable. Select the response text to copy it.</p>}
            <form onSubmit={submitMessage} className="mt-4 space-y-2 border-t border-border pt-4"><label htmlFor="assistant-message" className="text-sm font-medium">Message</label><Textarea ref={composerRef} id="assistant-message" value={messageDraft} maxLength={4000} disabled={busy || conversationStatus !== "ready"} onChange={(event) => { const textarea = event.currentTarget; updateMessageDraft(textarea.value); textarea.style.height = "auto"; textarea.style.height = `${Math.min(textarea.scrollHeight, 240)}px`; textarea.style.overflowY = textarea.scrollHeight > 240 ? "auto" : "hidden"; }} onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="Ask a question..." aria-invalid={Boolean(draftPromptError) || undefined} aria-describedby={`assistant-composer-hint assistant-composer-count${draftPromptError ? " assistant-prompt-error" : ""}`} className="min-h-24 max-h-60 resize-y" />{draftPromptError && <p id="assistant-prompt-error" role="alert" className="text-sm text-destructive">{draftPromptError}</p>}<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p id="assistant-composer-hint" className="text-xs leading-relaxed text-muted-foreground">Enter adds a line. Press Ctrl+Enter or Command+Enter to send. Only the selected context and attached sources are submitted.</p><div className="flex items-center justify-between gap-3 sm:justify-end"><span id="assistant-composer-count" className="text-xs tabular-nums text-muted-foreground">{messageDraft.length}/4000</span><Button type="submit" disabled={busy || conversationStatus !== "ready" || !messageDraft.trim() || messageDraft.trim().length > 4000}>{sendStatus !== "idle" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}{sendStatus === "streaming" ? "Receiving response..." : sendStatus === "sending" ? "Sending..." : "Send message"}</Button></div></div></form>
        </>}
      </section>
      </div>
    </>}

    <Dialog open={attachmentOpen} onOpenChange={setAttachmentOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Attach authorized documents</DialogTitle><DialogDescription>Choose ready documents from your account. Selected IDs are re-authorized by the assistant API on every request.</DialogDescription></DialogHeader><form onSubmit={(event) => { event.preventDefault(); setAppliedDocumentQuery(documentQuery.trim()); setDocumentSearchKey((value) => value + 1); }} className="flex gap-2"><label htmlFor="assistant-document-search" className="sr-only">Search authorized documents</label><Input id="assistant-document-search" type="search" value={documentQuery} maxLength={200} onChange={(event) => setDocumentQuery(event.target.value)} placeholder="Search your documents" /><Button type="submit" variant="outline" disabled={documentStatus === "loading"}>Search</Button></form>{documentError && <p role="alert" className="text-sm text-destructive">{documentError}</p>}{documentStatus === "loading" && <p role="status" className="py-5 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading authorized documents...</p>}{documentStatus === "ready" && documents.length === 0 && <p className="py-5 text-center text-sm text-muted-foreground">No ready authorized documents were returned.</p>}{documents.length > 0 && <ul className="max-h-[45dvh] space-y-2 overflow-y-auto">{documents.map((document) => <li key={document.id}><label className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-3 hover:bg-muted/30"><input type="checkbox" checked={selectedDocumentIds.includes(document.id)} onChange={(event) => setDocumentSelected(document, event.target.checked)} className="mt-1 size-4 accent-primary" /><span className="min-w-0"><span className="block break-words text-sm font-medium">{document.name}</span><span className="mt-1 block text-xs text-muted-foreground">{document.mimeType} · {document.status}</span></span></label></li>)}</ul>}<div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setAttachmentOpen(false)}>Cancel</Button><Button type="button" onClick={applyAttachments} disabled={documentStatus !== "ready"}>Attach selected ({selectedDocumentIds.length})</Button></div></DialogContent></Dialog>
  </div>;
}
