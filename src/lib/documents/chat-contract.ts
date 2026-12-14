import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export type DocumentChatCapabilities = {
  enabled: boolean;
  history: boolean;
  streaming: boolean;
  disabledReason: string | null;
};
export type DocumentChatCitation = {
  documentId: string;
  pageNumber: number;
  pageReference: string | null;
  excerpt: string | null;
};
export type DocumentChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: DocumentChatCitation[];
  omittedCitations: number;
};
export type DocumentConversationSummary = { id: string; title: string; updatedAt: string };
export type DocumentChatTask = {
  taskId: string;
  conversationId: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  message: DocumentChatMessage | null;
  failureMessage: string | null;
  retry: boolean;
};

function responseData(value: unknown, documentId: string) {
  if (!isRecord(value) || !isRecord(value.data) || value.data.documentId !== documentId) return null;
  return value.data;
}

export function parseDocumentChatCapabilities(value: unknown, documentId: string) {
  const data = responseData(value, documentId);
  const caps = data && isRecord(data.capabilities) ? data.capabilities : null;
  if (!caps) return null;
  if (caps.history === true && !Array.isArray(data?.conversations)) return null;
  const conversations = parseConversationSummaries(data?.conversations ?? []);
  if (!conversations) return null;
  return {
    capabilities: {
      enabled: caps.enabled === true,
      history: caps.history === true,
      streaming: caps.streaming === true,
      disabledReason: optionalText(caps.disabledReason),
    } satisfies DocumentChatCapabilities,
    conversations,
  };
}

export function parseConversationSummaries(value: unknown): DocumentConversationSummary[] | null {
  if (!Array.isArray(value)) return null;
  const conversations = value.flatMap((item): DocumentConversationSummary[] => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || typeof item.title !== "string" || !validDate(item.updatedAt)) return [];
    return [{ id: item.id, title: item.title, updatedAt: validDate(item.updatedAt) as string }];
  });
  if (conversations.length !== value.length) return null;
  return conversations;
}

export function parseDocumentChatCitations(value: unknown, documentId: string, pageCount: number | null = null) {
  if (!Array.isArray(value)) return { citations: [] as DocumentChatCitation[], omitted: value == null ? 0 : 1 };
  const citations: DocumentChatCitation[] = [];
  let omitted = 0;
  for (const item of value) {
    if (!isRecord(item) || item.documentId !== documentId) {
      omitted += 1;
      continue;
    }
    const pageNumber = typeof item.pageNumber === "number" ? item.pageNumber : item.page;
    if (typeof pageNumber !== "number" || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 10_000 || (pageCount !== null && pageNumber > pageCount)) {
      omitted += 1;
      continue;
    }
    citations.push({
      documentId,
      pageNumber,
      pageReference: optionalText(item.pageReference) ?? (typeof item.locator === "string" ? optionalText(item.locator) : null),
      excerpt: optionalText(item.excerpt),
    });
  }
  return { citations, omitted };
}

export function parseDocumentChatMessage(value: unknown, documentId: string, pageCount: number | null = null): DocumentChatMessage | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || (value.role !== "user" && value.role !== "assistant") || typeof value.content !== "string") return null;
  const refs = parseDocumentChatCitations(value.citations, documentId, pageCount);
  return { id: value.id, role: value.role, content: value.content, citations: refs.citations, omittedCitations: refs.omitted };
}

export function parseDocumentConversation(value: unknown, documentId: string, conversationId: string, pageCount: number | null = null) {
  const data = responseData(value, documentId);
  if (!data || data.conversationId !== conversationId || !Array.isArray(data.messages)) return null;
  const messages = data.messages.map((item) => parseDocumentChatMessage(item, documentId, pageCount));
  if (messages.some((message) => message === null)) return null;
  return messages as DocumentChatMessage[];
}

export function parseDocumentChatAnswer(value: unknown, documentId: string, pageCount: number | null = null) {
  const data = responseData(value, documentId);
  if (!data || typeof data.conversationId !== "string" || !data.conversationId) return null;
  const message = parseDocumentChatMessage(data.assistantMessage, documentId, pageCount);
  if (!message || message.role !== "assistant") return null;
  return { conversationId: data.conversationId, message };
}

export function parseDocumentChatTask(value: unknown, documentId: string, taskId: string, pageCount: number | null = null) {
  const data = responseData(value, documentId);
  if (!data || !taskId || data.taskId !== taskId || typeof data.conversationId !== "string" || !data.conversationId) return null;
  if (data.status !== "queued" && data.status !== "running" && data.status !== "completed" && data.status !== "failed" && data.status !== "cancelled") return null;
  const message = data.status === "completed" ? parseDocumentChatMessage(data.assistantMessage, documentId, pageCount) : null;
  if (data.status === "completed" && (!message || message.role !== "assistant")) return null;
  return {
    taskId,
    conversationId: data.conversationId,
    status: data.status,
    message,
    failureMessage: data.status === "failed" ? "The document chat service reported that this response failed." : null,
    retry: isRecord(data.actions) && data.actions.retry === true,
  } satisfies DocumentChatTask;
}
