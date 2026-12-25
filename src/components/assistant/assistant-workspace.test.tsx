import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { AssistantWorkspace } from "./assistant-workspace";

const capabilities = { data: { capabilities: { enabled: true, streaming: false }, contexts: [{ type: "general", label: "General" }, { type: "documents", label: "Documents" }, { type: "research", label: "Research" }] } };
const conversation = (id = "conversation-1", contextRefs: unknown[] = []) => ({ data: { id, title: "New question", updatedAt: "2026-12-10T10:00:00.000Z", contextType: "general", contextRefs, messages: [] } });

function message(content = "The policy sets a deadline.") {
  return { data: { conversationId: "conversation-1", assistantMessage: { id: "assistant-1", role: "assistant", content, citations: [{ resourceType: "document", resourceId: "doc-1", title: "Policy.pdf", pageNumber: 4, pageReference: "Page 4, section 2", excerpt: "Submit by June 30." }], followUpPrompts: ["Compare the exceptions."] } } };
}

function historyResponse(items: unknown[] = []) {
  return { data: items, page: { nextCursor: null } };
}

function httpResponse(payload: unknown, status = 200, contentType = "application/json") {
  return { ok: status >= 200 && status < 300, status, headers: { get: (name: string) => name.toLowerCase() === "content-type" ? contentType : null }, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("global AI assistant", () => {
  it("shows an unavailable state without fabricating conversations or replies", async () => {
    installFetch(async () => httpResponse({}, 404));
    render(<AssistantWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain("assistant or requested conversation is unavailable");
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
    expect(screen.queryByText(/The policy sets a deadline/)).toBeNull();
  });

  it("creates a conversation with an authorized document, sends context, and renders returned citations and follow-ups", async () => {
    const user = userEvent.setup();
    let createdRefs: unknown[] = [];
    let createdContextType = "general";
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/documents?status=ready") return httpResponse({ data: [{ id: "doc-1", name: "Policy.pdf", mimeType: "application/pdf", sizeBytes: 1000, status: "ready", createdAt: "2026-12-01T10:00:00.000Z", actions: { retry: false, remove: false } }], page: { nextCursor: null } });
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        createdRefs = body.contextRefs ?? [];
        createdContextType = body.contextType;
        return httpResponse({ data: { ...conversation("conversation-1", body.contextRefs).data, contextType: body.contextType } }, 201);
      }
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse({ data: { ...conversation("conversation-1", createdRefs).data, contextType: createdContextType } });
      if (url === "/api/v1/assistant/conversations/conversation-1/messages" && init?.method === "POST") return httpResponse(message());
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.selectOptions(await screen.findByRole("combobox", { name: "Context" }), "documents");
    const attachButton = await screen.findByRole("button", { name: "Attach documents" });
    await user.click(attachButton);
    const attachmentDialog = screen.getByRole("dialog", { name: "Attach authorized documents" });
    await user.click(await within(attachmentDialog).findByRole("checkbox", { name: /Policy.pdf/ }));
    await within(attachmentDialog).findByRole("button", { name: "Attach selected (1)" });
    await user.click(within(attachmentDialog).getByRole("button", { name: "Attach selected (1)" }));
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    const composer = await screen.findByRole("textbox", { name: "Message" });
    await user.type(composer, "What is the deadline?");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("The policy sets a deadline.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Policy.pdf" }).getAttribute("href")).toBe("/app/documents/doc-1?page=4");
    expect(screen.getByText("Submit by June 30.")).toBeDefined();
    const followUp = screen.getByRole("button", { name: "Compare the exceptions." });
    await user.click(followUp);
    expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("Compare the exceptions.");
    const create = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/assistant/conversations" && init?.method === "POST");
    expect(JSON.parse(String(create?.[1]?.body))).toMatchObject({ contextType: "documents", contextRefs: [{ type: "document", id: "doc-1", title: "Policy.pdf" }] });
    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/assistant/conversations/conversation-1/messages" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ content: "What is the deadline?", contextType: "documents", contextRefs: [{ id: "doc-1" }] });
    expect((post?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]).toBeTruthy();
    expect(String(post?.[1]?.body)).not.toMatch(/api.?key|provider.?secret/i);
  });

  it("loads authorized conversation history and searches the conversation list", async () => {
    const user = userEvent.setup();
    const summary = { id: "conversation-1", title: "Policy discussion", updatedAt: "2026-12-10T10:00:00.000Z" };
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url.startsWith("/api/v1/assistant/conversations?")) return httpResponse(historyResponse([summary]));
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse({ data: { ...conversation().data, title: summary.title, messages: [message().data.assistantMessage] } });
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await user.click(await screen.findByRole("button", { name: /Policy discussion/ }));
    expect(await screen.findByText("The policy sets a deadline.")).toBeDefined();
    await user.type(screen.getByRole("searchbox", { name: "Search conversations" }), "policy");
    await user.click(screen.getByRole("button", { name: "Search history" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/assistant/conversations?q=policy")).toBe(true));
  });

  it("keeps starter prompts as drafts until sent and copies service responses", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages" && init?.method === "POST") return httpResponse(message("A verified answer from the service."));
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    const composer = await screen.findByRole("textbox", { name: "Message" });
    await user.click(await screen.findByRole("button", { name: "Summarize selected sources" }));
    expect((composer as HTMLTextAreaElement).value).toBe("Summarize the key points in my selected sources.");
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/messages"))).toBe(false);

    await user.clear(composer);
    await user.type(composer, "Preserve my existing draft");
    await user.click(screen.getByRole("button", { name: "Find supporting evidence" }));
    expect((composer as HTMLTextAreaElement).value).toBe("Preserve my existing draft\nWhat evidence supports the main claim?");
    await user.clear(composer);
    await user.type(composer, "What is the deadline?");

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(await screen.findByText("A verified answer from the service.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Copy response" }));
    expect(writeText).toHaveBeenCalledWith("A verified answer from the service.");
    expect(screen.getByRole("button", { name: "Response copied" })).toBeDefined();
  });

  it("preserves unsent message drafts when switching conversations", async () => {
    const user = userEvent.setup();
    let conversationCount = 0;
    const summaries: { id: string; title: string; updatedAt: string }[] = [];
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url.startsWith("/api/v1/assistant/conversations?")) return httpResponse(historyResponse(summaries));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") {
        conversationCount += 1;
        const created = conversation(`conversation-${conversationCount}`);
        const title = `Conversation ${conversationCount}`;
        summaries.unshift({ id: created.data.id, title, updatedAt: created.data.updatedAt });
        return httpResponse({ data: { ...created.data, title } }, 201);
      }
      const detail = url.match(/^\/api\/v1\/assistant\/conversations\/(conversation-\d+)$/);
      if (detail) {
        const created = conversation(detail[1]);
        return httpResponse({ data: { ...created.data, title: `Conversation ${detail[1].split("-")[1]}` } });
      }
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await user.click(await screen.findByRole("button", { name: "New conversation" }));
    const composer = await screen.findByRole("textbox", { name: "Message" });
    await user.type(composer, "First conversation draft");
    await user.click(screen.getByRole("button", { name: "New conversation" }));
    await waitFor(() => expect((composer as HTMLTextAreaElement).value).toBe(""));
    await user.type(composer, "Second conversation draft");

    await user.click(screen.getByRole("button", { name: /Conversation 1/ }));
    await waitFor(() => expect((composer as HTMLTextAreaElement).value).toBe("First conversation draft"));
    await user.click(screen.getByRole("button", { name: /Conversation 2/ }));
    await waitFor(() => expect((composer as HTMLTextAreaElement).value).toBe("Second conversation draft"));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2);
  });

  it("shows conversation creation errors before a conversation exists", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse({}, 503);
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await user.click(await screen.findByRole("button", { name: "New conversation" }));
    expect((await screen.findByRole("alert")).textContent).toContain("assistant request failed");
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
  });

  it("renders only completed supported SSE responses", async () => {
    const user = userEvent.setup();
    const streamingCaps = { data: { capabilities: { enabled: true, streaming: true }, contexts: [{ type: "general", label: "General" }] } };
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(streamingCaps);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages") {
        const events = [
          'event: delta\ndata: {"text":"A streamed answer."}\n\n',
          'event: citations\ndata: {"citations":[{"resourceType":"topic","resourceId":"topic-1","title":"Policy topic"}]}\n\n',
          'event: done\ndata: {"conversationId":"conversation-1","messageId":"stream-1"}\n\n',
        ].join("");
        const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(events)); controller.close(); } });
        return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
      }
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    const composer = await screen.findByRole("textbox", { name: "Message" });
    await user.type(composer, "Summarize the topic");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("A streamed answer.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Policy topic" }).getAttribute("href")).toBe("/app/topics/topic-1");
    expect(fetchMock.mock.calls.some(([, init]) => (init?.headers as Record<string, string>)?.Accept === "application/json, text/event-stream")).toBe(true);
  });

  it.each([403, 202])("does not render a completed stream from HTTP %s", async (status) => {
    const user = userEvent.setup();
    const streamingCaps = { data: { capabilities: { enabled: true, streaming: true }, contexts: [{ type: "general", label: "General" }] } };
    installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(streamingCaps);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url.endsWith("/messages")) {
        const events = 'event: delta\ndata: {"text":"Unconfirmed answer"}\n\nevent: done\ndata: {"conversationId":"conversation-1","messageId":"stream-1"}\n\n';
        return new Response(events, { status, headers: { "content-type": "text/event-stream" } });
      }
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);
    await user.click(await screen.findByRole("button", { name: "New conversation" }));
    await user.type(await screen.findByRole("textbox", { name: "Message" }), "My question");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByText("Unconfirmed answer")).toBeNull();
    expect(screen.getByText("My question")).toBeDefined();
  });

  it("retries a rejected message with the same idempotency key", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages") return ++attempts === 1 ? httpResponse({}, 503) : httpResponse(message("Recovered answer."));
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    await user.type(await screen.findByRole("textbox", { name: "Message" }), "Retry this question");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await user.click(await screen.findByRole("button", { name: "Retry message" }));

    expect(await screen.findByText("Recovered answer.")).toBeDefined();
    const posts = fetchMock.mock.calls.filter(([input]) => String(input) === "/api/v1/assistant/conversations/conversation-1/messages");
    expect(posts).toHaveLength(2);
    expect((posts[0]?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]).toBe((posts[1]?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]);
  });

  it("polls asynchronous assistant tasks and retries only when the task advertises retry", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/assistant/conversations?") return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages") return httpResponse({ data: { taskId: "task-1", conversationId: "conversation-1", status: "queued" } }, 202);
      if (url === "/api/v1/assistant/tasks/task-1?conversationId=conversation-1") return httpResponse({ data: { taskId: "task-1", conversationId: "conversation-1", status: "failed", failure: { message: "The provider temporarily failed." }, actions: { retry: true } } });
      if (url === "/api/v1/assistant/tasks/task-1/retry" && init?.method === "POST") return httpResponse({ data: { taskId: "task-2", conversationId: "conversation-1", status: "running" } }, 202);
      if (url === "/api/v1/assistant/tasks/task-2?conversationId=conversation-1") return httpResponse({ data: { taskId: "task-2", conversationId: "conversation-1", status: "completed", assistantMessage: { id: "async-answer", role: "assistant", content: "The async answer completed.", citations: [], followUpPrompts: [] } } });
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    await user.type(await screen.findByRole("textbox", { name: "Message" }), "Run this asynchronously");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("button", { name: "Retry answer" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Retry answer" }));

    expect(await screen.findByText("The async answer completed.")).toBeDefined();
    const messagePost = fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/assistant/conversations/conversation-1/messages");
    const retryPost = fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/assistant/tasks/task-1/retry");
    expect((messagePost?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]).toBe((retryPost?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]);
  });

  it("cancels a persisted assistant task through its task lifecycle endpoint", async () => {
    const user = userEvent.setup();
    let cancelled = false;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url.startsWith("/api/v1/assistant/conversations?")) return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages") return httpResponse({ data: { taskId: "task-cancel", conversationId: "conversation-1", status: "queued" } }, 202);
      if (url === "/api/v1/assistant/tasks/task-cancel?conversationId=conversation-1") return httpResponse({ data: {
        taskId: "task-cancel", conversationId: "conversation-1", status: cancelled ? "cancelled" : "running", actions: { retry: false, cancel: !cancelled },
      } });
      if (url === "/api/v1/assistant/tasks/task-cancel/cancel" && init?.method === "POST") {
        cancelled = true;
        expect(JSON.parse(String(init.body))).toEqual({ reason: "user_requested", conversationId: "conversation-1" });
        return httpResponse({ data: { taskId: "task-cancel", conversationId: "conversation-1", status: "cancelled", actions: { retry: false, cancel: false } } });
      }
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    await user.type(await screen.findByRole("textbox", { name: "Message" }), "Stop this response");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await user.click(await screen.findByRole("button", { name: "Cancel response" }));

    expect((await screen.findByRole("alert")).textContent).toContain("response was cancelled");
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/assistant/tasks/task-cancel/cancel" && init?.method === "POST")).toBe(true);
  });

  it("stops the task spinner after a session error and resumes the same task on retry", async () => {
    const user = userEvent.setup();
    let statusAttempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/assistant/capabilities") return httpResponse(capabilities);
      if (url.startsWith("/api/v1/assistant/conversations?")) return httpResponse(historyResponse([]));
      if (url === "/api/v1/assistant/conversations" && init?.method === "POST") return httpResponse(conversation(), 201);
      if (url === "/api/v1/assistant/conversations/conversation-1") return httpResponse(conversation());
      if (url === "/api/v1/assistant/conversations/conversation-1/messages") return httpResponse({ data: { taskId: "task-session", conversationId: "conversation-1", status: "queued" } }, 202);
      if (url === "/api/v1/assistant/tasks/task-session?conversationId=conversation-1") {
        statusAttempts += 1;
        if (statusAttempts === 1) return httpResponse({}, 401);
        return httpResponse({ data: { taskId: "task-session", conversationId: "conversation-1", status: "completed", assistantMessage: { id: "answer-session", role: "assistant", content: "Recovered task answer.", citations: [], followUpPrompts: [] } } });
      }
      return httpResponse({}, 404);
    });
    render(<AssistantWorkspace />);

    await screen.findByRole("heading", { name: "AI Assistant" });
    await user.click(screen.getAllByRole("button", { name: /New conversation/ })[0] as HTMLElement);
    await user.type(await screen.findByRole("textbox", { name: "Message" }), "Keep checking my task");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect((await screen.findByRole("alert")).textContent).toContain("session expired");
    expect(screen.getByRole("button", { name: "Retry status check" })).toBeDefined();
    expect(screen.queryByText("The assistant service queued this response.")).toBeNull();
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/tasks/task-session?")).length).toBe(1);

    await user.click(screen.getByRole("button", { name: "Retry status check" }));
    expect(await screen.findByText("Recovered task answer.")).toBeDefined();
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/tasks/task-session?")).length).toBe(2);
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input).endsWith("/messages") && init?.method === "POST")).toHaveLength(1);
  });
});
