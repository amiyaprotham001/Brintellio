import { describe, expect, it } from "vitest";
import { assistantConversationsUrl, assistantDocumentSearchUrl, parseAssistantCapabilities, parseAssistantConversation, parseAssistantMessage, parseAssistantTask } from "./contracts";

const validConversation = {
  data: {
    id: "conversation-1",
    title: "Policy review",
    updatedAt: "2026-12-10T10:00:00.000Z",
    contextType: "documents",
    contextRefs: [{ type: "document", id: "doc-1", title: "Policy.pdf" }],
    messages: [{ id: "assistant-1", role: "assistant", content: "The policy states the deadline.", citations: [{ resourceType: "document", resourceId: "doc-1", title: "Policy.pdf", pageNumber: 4, pageReference: "Page 4", excerpt: "Submit by June 30." }], followUpPrompts: ["Compare the exceptions."] }],
  },
};

describe("global assistant contracts", () => {
  it("parses only service-advertised assistant contexts and streaming support", () => {
    expect(parseAssistantCapabilities({ data: { capabilities: { enabled: true, streaming: true }, contexts: [{ type: "general", label: "General" }, { type: "documents", label: "Documents" }] } })).toMatchObject({ enabled: true, streaming: true, contexts: [{ type: "general" }, { type: "documents" }] });
    expect(parseAssistantCapabilities({ data: { capabilities: { enabled: true, streaming: false }, contexts: [{ type: "provider-secret", label: "Internal provider" }] } })).toBeNull();
  });

  it("validates conversation ownership identity and source citations", () => {
    expect(parseAssistantConversation(validConversation, "conversation-1")?.messages[0]?.citations[0]).toMatchObject({ resourceType: "document", resourceId: "doc-1", pageNumber: 4 });
    expect(parseAssistantConversation(validConversation, "foreign-conversation")).toBeNull();
    expect(parseAssistantMessage({ id: "m-1", role: "assistant", content: "answer", citations: [{ resourceType: "document", resourceId: "doc-1", title: "Policy.pdf", pageNumber: -4 }] })).toBeNull();
    expect(parseAssistantMessage({ id: "m-2", role: "assistant", content: "answer", followUpPrompts: [" "] })).toBeNull();
  });

  it("requires matching task and conversation IDs for asynchronous answers", () => {
    const queued = { data: { taskId: "task-1", conversationId: "conversation-1", status: "queued", actions: { retry: false } } };
    expect(parseAssistantTask(queued, "conversation-1", "task-1")?.status).toBe("queued");
    expect(parseAssistantTask(queued, "conversation-2", "task-1")).toBeNull();
    expect(parseAssistantTask(queued, "conversation-1", "task-2")).toBeNull();
    expect(parseAssistantTask({ data: { ...queued.data, status: "failed", failure: { message: "provider secret diagnostic" } } }, "conversation-1")?.failureMessage).toBe("The assistant service reported that this response failed.");
  });

  it("builds conversation and private-document request filters", () => {
    expect(assistantConversationsUrl(" policy ", "page+2")).toBe("/api/v1/assistant/conversations?q=policy&cursor=page%2B2");
    expect(assistantDocumentSearchUrl("policy")).toBe("/api/v1/documents?q=policy&status=ready");
  });
});
