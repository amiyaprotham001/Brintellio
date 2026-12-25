import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { DocumentChat } from "./document-chat";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function capabilities(options: { enabled?: boolean; history?: boolean; streaming?: boolean } = {}) {
  const history = options.history ?? false;
  return { data: {
    documentId: "doc-1",
    capabilities: { enabled: options.enabled ?? true, history, streaming: options.streaming ?? false, disabledReason: "Chat is unavailable." },
    conversations: history ? [{ id: "thread-1", title: "Earlier question", updatedAt: "2026-12-01T10:00:00.000Z" }] : [],
  } };
}

function answer(citations: unknown[] = []) {
  return { data: {
    documentId: "doc-1",
    conversationId: "thread-new",
    assistantMessage: { id: "answer-1", role: "assistant", content: "The report describes the forecast.", citations },
  } };
}

function httpResponse(payload: unknown, status = 200, contentType = "application/json") {
  return { ok: status >= 200 && status < 300, status, headers: { get: (name: string) => name.toLowerCase() === "content-type" ? contentType : null }, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("document chat", () => {
  it("does not treat a mocked 202 event stream as a completed answer", async () => {
    const user = userEvent.setup();
    const events = 'event: start\ndata: {"conversationId":"thread-stream"}\n\nevent: delta\ndata: {"text":"Unconfirmed answer"}\n\nevent: done\ndata: {"conversationId":"thread-stream","messageId":"answer"}\n\n';
    installFetch(async (_input, init) => init?.method === "POST"
      ? new Response(events, { status: 202, headers: { "content-type": "text/event-stream" } })
      : httpResponse(capabilities({ streaming: true })));
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);
    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Explain the summary");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByText("Unconfirmed answer")).toBeNull();
  });
  it("shows the selected document context and does not enable chat when the service disables it", async () => {
    installFetch(async () => httpResponse(capabilities({ enabled: false })));
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={8} onCitation={vi.fn()} />);

    expect(await screen.findByText("Chat is unavailable.")).toBeDefined();
    expect(screen.getByText("Regional report.pdf")).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();
  });

  it("retries capability loading without inventing a disabled state", async () => {
    let attempts = 0;
    const fetchMock = installFetch(async () => {
      attempts += 1;
      return attempts === 1 ? httpResponse({}, 503) : httpResponse(capabilities({ enabled: false }));
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={8} onCitation={vi.fn()} />);

    expect((await screen.findByRole("alert")).textContent).toContain("request could not be completed");
    await userEvent.click(screen.getByRole("button", { name: "Retry capabilities" }));
    expect(await screen.findByText("Chat is unavailable.")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();
  });

  it("sends to the selected document and opens only valid citations for that document", async () => {
    const user = userEvent.setup();
    const onCitation = vi.fn();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/documents/doc-1/chat" && !init?.method) return httpResponse(capabilities());
      if (String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST") return httpResponse(answer([
        { documentId: "doc-1", pageNumber: 2, pageReference: "Page 2, paragraph 3", excerpt: "Revenue increased." },
        { documentId: "doc-2", pageNumber: 1, pageReference: "Other document" },
        { documentId: "doc-1", pageNumber: 9 },
      ]));
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={onCitation} />);

    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "What changed?");
    await user.click(screen.getByRole("button", { name: "Send question" }));

    expect(await screen.findByText("The report describes the forecast.")).toBeDefined();
    const citation = screen.getByRole("button", { name: "Open page 2 in this document" });
    expect(screen.queryByRole("button", { name: "Open Other document in this document" })).toBeNull();
    expect(screen.getByText(/Some citations were omitted/)).toBeDefined();
    await user.click(citation);
    expect(onCitation).toHaveBeenCalledWith(2);
    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ message: "What changed?" });
  });

  it("loads conversation history only for the selected document and conversation", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/doc-1/chat") return httpResponse(capabilities({ history: true }));
      if (String(input) === "/api/v1/documents/doc-1/chat/thread-1") return httpResponse({ data: {
        documentId: "doc-1",
        conversationId: "thread-1",
        messages: [{ id: "history-1", role: "assistant", content: "Archived answer.", citations: [{ documentId: "doc-1", pageNumber: 3 }, { documentId: "doc-1", pageNumber: 6 }] }],
      } });
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);

    const historySelect = await screen.findByRole("combobox", { name: "Conversation history" });
    await user.selectOptions(historySelect, "thread-1");
    expect(await screen.findByText("Archived answer.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Open page 3 in this document" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Open page 6 in this document" })).toBeNull();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents/doc-1/chat/thread-1")).toBe(true);
  });

  it("retries a failed message with its original idempotency key", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/documents/doc-1/chat" && !init?.method) return httpResponse(capabilities());
      if (String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST") {
        attempts += 1;
        return attempts === 1 ? httpResponse({}, 503) : httpResponse(answer());
      }
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);

    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Summarize this report");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    await screen.findByRole("button", { name: "Retry message" });
    await user.click(screen.getByRole("button", { name: "Retry message" }));
    expect(await screen.findByText("The report describes the forecast.")).toBeDefined();

    const posts = fetchMock.mock.calls.filter(([input, init]) => String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST");
    expect(posts).toHaveLength(2);
    expect((posts[0]?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]).toBe((posts[1]?.[1]?.headers as Record<string, string>)?.["Idempotency-Key"]);
  });

  it("stops the task spinner on session expiry and resumes status polling without reposting", async () => {
    const user = userEvent.setup();
    let statusAttempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/documents/doc-1/chat" && !init?.method) return httpResponse(capabilities());
      if (url === "/api/v1/documents/doc-1/chat" && init?.method === "POST") return httpResponse({ data: { documentId: "doc-1", taskId: "task-chat", conversationId: "thread-new", status: "queued" } }, 202);
      if (url === "/api/v1/documents/doc-1/chat/tasks/task-chat?conversationId=thread-new") {
        statusAttempts += 1;
        if (statusAttempts === 1) return httpResponse({}, 401);
        return httpResponse({ data: { documentId: "doc-1", taskId: "task-chat", conversationId: "thread-new", status: "completed", assistantMessage: { id: "async-message", role: "assistant", content: "Recovered document answer.", citations: [] } } });
      }
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);

    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Check the document task");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect((await screen.findByRole("alert")).textContent).toContain("session expired");
    expect(screen.getByRole("button", { name: "Retry status check" })).toBeDefined();
    expect(screen.queryByText("The document chat service queued this response.")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Retry status check" }));
    expect(await screen.findByText("Recovered document answer.")).toBeDefined();
    expect(screen.getByText("No usable page citations were returned. Verify claims against the document.")).toBeDefined();
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/tasks/task-chat?")).length).toBe(2);
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST")).toHaveLength(1);
  });

  it("provides retry for failed history loads without showing a new-conversation empty state", async () => {
    const user = userEvent.setup();
    let historyAttempts = 0;
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/doc-1/chat") return httpResponse(capabilities({ history: true }));
      if (String(input) === "/api/v1/documents/doc-1/chat/thread-1") {
        historyAttempts += 1;
        if (historyAttempts === 1) return httpResponse({}, 503);
        return httpResponse({ data: { documentId: "doc-1", conversationId: "thread-1", messages: [{ id: "history-recovered", role: "assistant", content: "History recovered.", citations: [] }] } });
      }
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);

    await user.selectOptions(await screen.findByRole("combobox", { name: "Conversation history" }), "thread-1");
    expect(await screen.findByRole("button", { name: "Retry conversation history" })).toBeDefined();
    expect(screen.queryByText("Start with a question about this document")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Retry conversation history" }));
    expect(await screen.findByText("History recovered.")).toBeDefined();
    expect(screen.getByText("No usable page citations were returned. Verify claims against the document.")).toBeDefined();
    expect(historyAttempts).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("renders supported streaming output and its document-scoped citations", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/documents/doc-1/chat" && !init?.method) return httpResponse(capabilities({ streaming: true }));
      if (String(input) === "/api/v1/documents/doc-1/chat" && init?.method === "POST") {
        const events = [
          'event: start\ndata: {"conversationId":"thread-stream"}\n\n',
          'event: delta\ndata: {"text":"Streamed answer."}\n\n',
          'event: citations\ndata: {"citations":[{"documentId":"doc-1","pageNumber":1},{"documentId":"doc-2","pageNumber":1}]}\n\n',
          'event: done\ndata: {"conversationId":"thread-stream","messageId":"stream-1"}\n\n',
        ].join("");
        const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(events)); controller.close(); } });
        return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
      }
      return httpResponse({}, 404);
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);

    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Explain the summary");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect(await screen.findByText("Streamed answer.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Open page 1 in this document" })).toBeDefined();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("rejects answers for a different existing conversation", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input).endsWith("/chat/thread-1")) return httpResponse({ data: { documentId: "doc-1", conversationId: "thread-1", messages: [] } });
      if (init?.method === "POST") return httpResponse(answer());
      return httpResponse(capabilities({ history: true }));
    });
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Conversation history" }), "thread-1");
    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "What changed?");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect((await screen.findByRole("alert")).textContent).toContain("incomplete response");
    expect(screen.queryByText("The report describes the forecast.")).toBeNull();
  });

  it("does not consume an error response as a successful event stream", async () => {
    const user = userEvent.setup();
    installFetch(async (_input, init) => init?.method === "POST"
      ? new Response('event: delta\ndata: {"text":"Invalid answer"}\n\n', { status: 503, headers: { "content-type": "text/event-stream" } })
      : httpResponse(capabilities({ streaming: true })));
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={4} onCitation={vi.fn()} />);
    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Explain the summary");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be completed");
    expect(screen.queryByText("Invalid answer")).toBeNull();
  });
});
