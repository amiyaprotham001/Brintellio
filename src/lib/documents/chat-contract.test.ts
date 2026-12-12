import { describe, expect, it } from "vitest";
import { parseDocumentChatAnswer, parseDocumentChatCitations, parseDocumentChatMessage, parseDocumentChatTask, parseDocumentConversation } from "./chat-contract";

describe("document chat contracts", () => {
  it("keeps citations within the selected document and known page range", () => {
    const parsed = parseDocumentChatCitations([
      { documentId: "doc-1", pageNumber: 2, pageReference: "Page 2, paragraph 3", excerpt: "Evidence." },
      { documentId: "doc-2", pageNumber: 1 },
      { documentId: "doc-1", pageNumber: 3 },
      { documentId: "doc-1", pageNumber: 0 },
    ], "doc-1", 2);

    expect(parsed.citations).toEqual([{ documentId: "doc-1", pageNumber: 2, pageReference: "Page 2, paragraph 3", excerpt: "Evidence." }]);
    expect(parsed.omitted).toBe(3);
    expect(parseDocumentChatMessage({ id: "m-1", role: "assistant", content: "Evidence.", citations: [
      { documentId: "doc-2", pageNumber: 1 },
      { documentId: "doc-1", pageNumber: 3 },
    ] }, "doc-1", 2)?.omittedCitations).toBe(2);
  });

  it("omits citations beyond unknown page counts only when a bound is available", () => {
    const refs = [{ documentId: "doc-1", pageNumber: 99 }];
    expect(parseDocumentChatCitations(refs, "doc-1", null).citations).toHaveLength(1);
    expect(parseDocumentChatCitations(refs, "doc-1", 4)).toMatchObject({ citations: [], omitted: 1 });
  });

  it("rejects a response or conversation belonging to another document or thread", () => {
    const response = { data: { documentId: "doc-2", conversationId: "thread-1", assistantMessage: { id: "m-1", role: "assistant", content: "Answer", citations: [] } } };
    expect(parseDocumentChatAnswer(response, "doc-1")).toBeNull();
    expect(parseDocumentConversation(response, "doc-1", "thread-1")).toBeNull();
    expect(parseDocumentConversation({ data: { ...response.data, documentId: "doc-1", messages: [] } }, "doc-1", "thread-2")).toBeNull();
  });

  it("replaces private task diagnostics with a safe failure message", () => {
    const task = parseDocumentChatTask({ data: { documentId: "doc-1", taskId: "task-1", conversationId: "thread-1", status: "failed", failure: { message: "provider token leaked" } } }, "doc-1", "task-1");
    expect(task?.failureMessage).toBe("The document chat service reported that this response failed.");
    expect(task?.failureMessage).not.toContain("provider token");
  });
});
