import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export type AssistantContextType = "general" | "documents" | "articles" | "research";
export type AssistantContextOption = { type: AssistantContextType; label: string };
export type AssistantContextRef = { type: "article" | "document" | "research" | "topic"; id: string; title: string };
export type AssistantCitation = {
  resourceType: "article" | "document" | "research" | "topic";
  resourceId: string;
  title: string;
  excerpt: string | null;
  pageNumber: number | null;
  pageReference: string | null;
  locator: string | null;
};
export type AssistantMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: AssistantCitation[];
  followUpPrompts: string[];
};
export type AssistantConversationSummary = { id: string; title: string; updatedAt: string };
export type AssistantConversation = {
  id: string;
  title: string;
  updatedAt: string;
  contextType: AssistantContextType;
  contextRefs: AssistantContextRef[];
  messages: AssistantMessage[];
};
export type AssistantCapabilities = { enabled: boolean; streaming: boolean; contexts: AssistantContextOption[] };
export type AssistantTask = { taskId: string; conversationId: string; status: "queued" | "running" | "completed" | "failed" | "cancelled"; message: AssistantMessage | null; failureMessage: string | null; retry: boolean; cancel: boolean };

const contextTypes: AssistantContextType[] = ["general", "documents", "articles", "research"];
const resourceTypes = ["article", "document", "research", "topic"] as const;

function parseContextType(value: unknown): AssistantContextType | null {
  return typeof value === "string" && contextTypes.includes(value as AssistantContextType) ? value as AssistantContextType : null;
}

export function parseAssistantCapabilities(value: unknown): AssistantCapabilities | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.capabilities) || !Array.isArray(value.data.contexts)) return null;
  const caps = value.data.capabilities;
  if (typeof caps.enabled !== "boolean" || typeof caps.streaming !== "boolean") return null;
  const contexts = value.data.contexts.map((item): AssistantContextOption | null => {
    if (!isRecord(item) || typeof item.label !== "string" || !item.label.trim()) return null;
    const type = parseContextType(item.type);
    return type ? { type, label: item.label.trim() } : null;
  });
  if (contexts.some((item) => item === null) || contexts.length === 0 || new Set(contexts.map((item) => item?.type)).size !== contexts.length) return null;
  return { enabled: caps.enabled, streaming: caps.streaming, contexts: contexts as AssistantContextOption[] };
}

function parseContextRef(value: unknown): AssistantContextRef | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.title !== "string" || !value.title.trim() || !(resourceTypes as readonly unknown[]).includes(value.type)) return null;
  return { type: value.type as AssistantContextRef["type"], id: value.id, title: value.title.trim() };
}

function parseCitation(value: unknown): AssistantCitation | null {
  if (!isRecord(value) || !(resourceTypes as readonly unknown[]).includes(value.resourceType) || typeof value.resourceId !== "string" || !value.resourceId || typeof value.title !== "string" || !value.title.trim()) return null;
  const pageNumber = value.pageNumber;
  if (pageNumber !== null && pageNumber !== undefined && (typeof pageNumber !== "number" || !Number.isSafeInteger(pageNumber) || pageNumber < 1)) return null;
  return {
    resourceType: value.resourceType as AssistantCitation["resourceType"],
    resourceId: value.resourceId,
    title: value.title.trim(),
    excerpt: optionalText(value.excerpt),
    pageNumber: typeof pageNumber === "number" ? pageNumber : null,
    pageReference: optionalText(value.pageReference),
    locator: optionalText(value.locator),
  };
}

export function parseAssistantCitations(value: unknown): AssistantCitation[] | null {
  if (!Array.isArray(value)) return null;
  const citations = value.map(parseCitation);
  return citations.some((citation) => citation === null) ? null : citations as AssistantCitation[];
}

export function parseAssistantFollowUps(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)) return null;
  return value as string[];
}

export function parseAssistantMessage(value: unknown): AssistantMessage | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || (value.role !== "user" && value.role !== "assistant") || typeof value.content !== "string") return null;
  const rawCitations = value.citations ?? [];
  const rawFollowUps = value.followUpPrompts ?? [];
  if (!Array.isArray(rawCitations) || !Array.isArray(rawFollowUps)) return null;
  const citations = parseAssistantCitations(rawCitations);
  const followUps = parseAssistantFollowUps(rawFollowUps);
  if (!citations || !followUps) return null;
  return { id: value.id, role: value.role, content: value.content, citations, followUpPrompts: followUps };
}

function parseContextRefs(value: unknown): AssistantContextRef[] | null {
  if (!Array.isArray(value)) return null;
  const refs = value.map(parseContextRef);
  return refs.some((ref) => ref === null) ? null : refs as AssistantContextRef[];
}

function parseSummary(value: unknown): AssistantConversationSummary | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.title !== "string" || !value.title.trim()) return null;
  const updatedAt = validDate(value.updatedAt);
  return updatedAt ? { id: value.id, title: value.title.trim(), updatedAt } : null;
}

export function parseAssistantConversationList(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || (value.page.nextCursor !== null && typeof value.page.nextCursor !== "string")) return null;
  const conversations = value.data.map(parseSummary);
  if (conversations.some((conversation) => conversation === null)) return null;
  return { conversations: conversations as AssistantConversationSummary[], nextCursor: value.page.nextCursor as string | null };
}

export function parseAssistantConversation(value: unknown, expectedId?: string): AssistantConversation | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  const data = value.data;
  if (typeof data.id !== "string" || !data.id || (expectedId && expectedId !== data.id) || typeof data.title !== "string" || !data.title.trim() || !validDate(data.updatedAt) || !Array.isArray(data.messages)) return null;
  const contextType = parseContextType(data.contextType);
  const contextRefs = parseContextRefs(data.contextRefs ?? []);
  const messages = data.messages.map(parseAssistantMessage);
  if (!contextType || !contextRefs || messages.some((message) => message === null)) return null;
  return { id: data.id, title: data.title.trim(), updatedAt: validDate(data.updatedAt) as string, contextType, contextRefs, messages: messages as AssistantMessage[] };
}

export function parseAssistantMessageResult(value: unknown, conversationId: string) {
  if (!isRecord(value) || !isRecord(value.data) || value.data.conversationId !== conversationId) return null;
  const message = parseAssistantMessage(value.data.assistantMessage);
  return message?.role === "assistant" ? message : null;
}

export function parseAssistantTask(value: unknown, conversationId: string, taskId?: string): AssistantTask | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  const data = value.data;
  if (typeof data.taskId !== "string" || !data.taskId || (taskId && data.taskId !== taskId) || data.conversationId !== conversationId || !["queued", "running", "completed", "failed", "cancelled"].includes(String(data.status))) return null;
  const status = data.status as AssistantTask["status"];
  const message = status === "completed" ? parseAssistantMessage(data.assistantMessage) : null;
  if (status === "completed" && (!message || message.role !== "assistant")) return null;
  return { taskId: data.taskId, conversationId, status, message, failureMessage: status === "failed" ? "The assistant service reported that this response failed." : null, retry: isRecord(data.actions) && data.actions.retry === true, cancel: isRecord(data.actions) && data.actions.cancel === true };
}

export function assistantConversationsUrl(query: string, cursor: string | null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/assistant/conversations?${params.toString()}`;
}

export function assistantDocumentSearchUrl(query: string, cursor: string | null = null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  params.set("status", "ready");
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/documents?${params.toString()}`;
}
