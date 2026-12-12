import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("document chat", () => {
  it("shows the selected document context and does not enable chat when the service disables it", async () => {
    installFetch(async () => httpResponse(capabilities({ enabled: false })));
    render(<DocumentChat documentId="doc-1" documentName="Regional report.pdf" pageCount={8} onCitation={vi.fn()} />);

    expect(await screen.findByText("Chat is unavailable.")).toBeDefined();
    expect(screen.getByText("Regional report.pdf")).toBeDefined();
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
    const citation = screen.getByRole("button", { name: "Open Page 2, paragraph 3 in this document" });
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
});
