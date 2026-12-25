import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { ResearchDashboard as Dashboard } from "./research-dashboard";

function ResearchDashboard({ initialTaskId }: { initialTaskId?: string }) {
  return <Dashboard initialTaskId={initialTaskId} submissionAvailable />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function historyResponse(data: unknown[], nextCursor: string | null = null) {
  return { data, page: { nextCursor }, meta: { requestId: "research-test" } };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("research dashboard", () => {
  it("does not report empty mocked history while a continuation is available", async () => {
    installFetch(async () => httpResponse(historyResponse([], "next")));
    render(<Dashboard />);
    expect(await screen.findByRole("button", { name: "Load more research" })).toBeDefined();
    expect(screen.queryByText("No research history matches these filters.")).toBeNull();
  });
  it("keeps the draft editable and rejects form submission before capability is verified", async () => {
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<Dashboard />);
    await screen.findByText("Research history is not connected yet.");
    const draft = screen.getByRole<HTMLTextAreaElement>("textbox", { name: /^Research question/ });
    fireEvent.change(draft, { target: { value: "A draft question that must not be sent" } });
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Submit research" });
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.form!);
    expect(draft.value).toBe("A draft question that must not be sent");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
  it("validates the question and scope before making a submission", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<ResearchDashboard />);
    await screen.findByText("Research history is not connected yet.");

    await user.click(screen.getByRole("button", { name: "Submit research" }));
    expect(screen.getByText(/at least 20 characters/)).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBeUndefined();
  });

  it("submits the validated request contract and displays only the accepted task status", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ taskId: "task-123", status: "queued" }, 202);
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    await user.type(screen.getByPlaceholderText("What question should the research investigate?"), "How has urban transit funding changed since 2020?");
    await user.type(screen.getByLabelText("Topic (optional)"), "Public transit");
    await user.click(screen.getByRole("checkbox", { name: "Academic sources" }));
    await user.type(screen.getByLabelText("Published from"), "2021-01-01");
    await user.selectOptions(screen.getByLabelText("Research depth"), "detailed");
    await user.click(screen.getByRole("button", { name: "Submit research" }));

    expect(await screen.findByText(/Research request accepted by the service/)).toBeDefined();
    expect(screen.getByText(/Current service status: queued/)).toBeDefined();
    expect(screen.getByText(/No completed report is implied/)).toBeDefined();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(postCall).toBeDefined();
    expect(String(postCall?.[0])).toBe("/api/v1/research");
    expect(new Headers(postCall?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
      question: "How has urban transit funding changed since 2020?",
      scope: { topic: "Public transit", resourceTypes: ["academic"], since: "2021-01-01" },
      depth: "detailed",
    });
    expect(screen.queryByText(/Research completed/)).toBeNull();
  });

  it("shows research history from the API and submits relevant history filters", async () => {
    const user = userEvent.setup();
    const task = { id: "task-1", question: "What changed in public transit investment?", status: "completed_with_limitations", createdAt: "2026-12-01T10:00:00.000Z", projectName: "Transit" };
    const fetchMock = installFetch(async (input) => {
      const url = new URL(String(input), "https://brintellio.example.test");
      if (url.searchParams.has("status")) return httpResponse(historyResponse([task]));
      return httpResponse(historyResponse([task]));
    });
    render(<ResearchDashboard />);

    expect(await screen.findByText(task.question)).toBeDefined();
    expect(screen.getByText("Project: Transit")).toBeDefined();
    expect(within(screen.getByRole("listitem")).getByText("Partial results")).toBeDefined();
    await user.type(screen.getByLabelText("Search research"), "transit");
    await user.selectOptions(screen.getByLabelText("Status"), "completed_with_limitations");
    await user.type(screen.getByLabelText("From"), "2026-11-01");
    await user.type(screen.getByLabelText("To"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Filter history" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const params = new URL(String(fetchMock.mock.calls[1][0]), "https://brintellio.example.test").searchParams;
    expect(params.get("q")).toBe("transit");
    expect(params.get("status")).toBe("completed_with_limitations");
    expect(params.get("from")).toBe("2026-11-01");
    expect(params.get("to")).toBe("2026-12-01");
  });

  it("rejects malformed date filters from a deep link before making the history request", async () => {
    window.history.replaceState(null, "", "/?from=2026-02-31&to=2026-02-01");
    const fetchMock = installFetch(async () => httpResponse(historyResponse([])));
    render(<ResearchDashboard />);

    expect((await screen.findByRole("alert")).textContent).toContain("Enter a valid start date.");
    expect(screen.getByLabelText("From").getAttribute("aria-describedby")).toBe("research-history-date-error");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const requested = new URL(String(fetchMock.mock.calls.at(-1)?.[0]), "https://brintellio.example.test");
    expect(requested.searchParams.has("from")).toBe(false);
    expect(requested.searchParams.has("to")).toBe(false);
  });

  it("preserves the question when the service returns an empty task ID", async () => {
    const user = userEvent.setup();
    installFetch(async (_input, init) => init?.method === "POST"
      ? httpResponse({ taskId: "  ", status: "queued" }, 202)
      : httpResponse(historyResponse([])));
    render(<ResearchDashboard />);
    const question = "How has public transit investment changed?";
    const textbox = screen.getByPlaceholderText("What question should the research investigate?");
    await user.type(textbox, question);
    await user.click(screen.getByRole("button", { name: "Submit research" }));

    expect((await screen.findByRole("alert")).textContent).toContain("did not return the required accepted-task response");
    expect((textbox as HTMLTextAreaElement).value).toBe(question);
    expect(screen.queryByText(/Research request accepted/)).toBeNull();
  });

  it("guards against duplicate research requests while the first submission is pending", async () => {
    let resolveSubmission!: (response: unknown) => void;
    const pendingResponse = new Promise<unknown>((resolve) => { resolveSubmission = resolve; });
    const fetchMock = installFetch(async (_input, init) => init?.method === "POST" ? pendingResponse : httpResponse(historyResponse([])));
    render(<ResearchDashboard />);
    const question = screen.getByPlaceholderText("What question should the research investigate?");
    fireEvent.change(question, { target: { value: "How has public transit investment changed?" } });
    const form = screen.getByRole("button", { name: "Submit research" }).closest("form");
    expect(form).not.toBeNull();

    act(() => {
      fireEvent.submit(form as HTMLFormElement);
      fireEvent.submit(form as HTMLFormElement);
    });

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    resolveSubmission(httpResponse({ taskId: "task-once", status: "queued" }, 202));
    expect(await screen.findByText(/Research request accepted by the service/)).toBeDefined();
  });

  it("reuses the submission idempotency key after an uncertain response", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchMock = installFetch(async (_input, init) => {
      if (init?.method === "POST") {
        attempts += 1;
        return attempts === 1 ? httpResponse({}, 500) : httpResponse({ taskId: "task-retry", status: "queued" }, 202);
      }
      return httpResponse(historyResponse([]));
    });
    render(<ResearchDashboard />);
    await user.type(screen.getByPlaceholderText("What question should the research investigate?"), "How has public transit investment changed?");
    await user.click(screen.getByRole("button", { name: "Submit research" }));
    expect(await screen.findByText(/submission outcome could not be confirmed/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Submit research" }));
    expect(await screen.findByText(/Research request accepted/)).toBeDefined();
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    const key = new Headers(posts[0][1]?.headers).get("Idempotency-Key");
    expect(key).toBeTruthy();
    expect(new Headers(posts[1][1]?.headers).get("Idempotency-Key")).toBe(key);
  });

  it("opens a library-selected research task through the authorized task endpoint", async () => {
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/research?") return httpResponse(historyResponse([]));
      if (String(input) === "/api/v1/research/task-from-library") return httpResponse({ data: { id: "task-from-library", status: "running", progress: { percent: 40 }, actions: { retry: false, cancel: false } } });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard initialTaskId="task-from-library" />);

    expect(await screen.findByRole("article", { name: "Research task task-from-library" })).toBeDefined();
    expect(screen.getByText("40%")).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/research/task-from-library")).toBe(true);
  });

  it("does not present completed results when the research API is unavailable", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<ResearchDashboard />);
    await screen.findByText("Research history is not connected yet.");
    await user.type(screen.getByPlaceholderText("What question should the research investigate?"), "What changed in clean energy investment over the past decade?");
    await user.click(screen.getByRole("button", { name: "Submit research" }));

    expect(await screen.findByText(/Research submission is not connected yet/)).toBeDefined();
    expect(screen.getByText(/request could not be confirmed/)).toBeDefined();
    expect(screen.queryByText(/Research completed/)).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
  });

  it("reports loading and unavailable history with its required endpoint", async () => {
    installFetch(async () => httpResponse({ error: {} }, 404));
    render(<ResearchDashboard />);

    expect(screen.getByRole("status").textContent).toContain("Loading research history");
    expect(await screen.findByText(/GET \/api\/v1\/research/)).toBeDefined();
    expect(screen.queryByText(/fictional research/i)).toBeNull();
  });

  it("keeps loaded research history visible and retries a failed later page", async () => {
    const user = userEvent.setup();
    const firstTask = { id: "task-first", question: "First authorized research question", status: "completed", createdAt: "2026-12-01T10:00:00.000Z", projectName: null };
    const secondTask = { ...firstTask, id: "task-second", question: "Second authorized research question" };
    let nextPageAttempts = 0;
    installFetch(async (input) => {
      if (String(input).includes("cursor=next")) {
        nextPageAttempts += 1;
        if (nextPageAttempts === 1) return httpResponse({ error: {} }, 500);
        return httpResponse(historyResponse([secondTask]));
      }
      return httpResponse(historyResponse([firstTask], "next"));
    });
    render(<ResearchDashboard />);

    expect(await screen.findByText(firstTask.question)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more research" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The next page could not be loaded");
    expect(screen.getByText(firstTask.question)).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Retry loading research" }));
    expect(await screen.findByText(secondTask.question)).toBeDefined();
  });

  it("renders service-reported lifecycle and progress, then cancels only when advertised", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["task-live"]));
    let detail: unknown = { id: "task-live", status: "analyzing_evidence", progress: { stage: "analyzing_evidence", percent: 38 }, actions: { retry: false, cancel: true } };
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/research?" || url === "/api/v1/research") return httpResponse(historyResponse([]));
      if (init?.method === "POST" && url.endsWith("/cancel")) {
        detail = { id: "task-live", status: "cancelled", progress: { stage: "analyzing_evidence", percent: 38 }, actions: { retry: false, cancel: false } };
        return httpResponse({ data: detail }, 200);
      }
      if (url === "/api/v1/research/task-live") return httpResponse({ data: detail });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    const taskCard = await screen.findByRole("article", { name: "Research task task-live" });
    expect(within(taskCard).getByText("Analyzing evidence", { selector: "p" })).toBeDefined();
    expect(within(taskCard).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("38");
    expect(within(taskCard).getByRole("button", { name: "Cancel research" })).toBeDefined();
    expect(within(taskCard).queryByRole("button", { name: "Retry research" })).toBeNull();

    await user.click(within(taskCard).getByRole("button", { name: "Cancel research" }));
    expect(await within(taskCard).findByText("Cancelled", { selector: "p" })).toBeDefined();
    expect(within(taskCard).queryByRole("button", { name: "Cancel research" })).toBeNull();
    const cancelCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(cancelCall?.[0]).toBe("/api/v1/research/task-live/cancel");
  });

  it("keeps partial completion distinct and links service citations to report sources", async () => {
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["task-partial"]));
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/research?" || url === "/api/v1/research") return httpResponse(historyResponse([]));
      if (url === "/api/v1/research/task-partial") return httpResponse({ data: {
        id: "task-partial",
        question: "What can available regional transit data establish?",
        status: "completed_with_limitations",
        report: { mainFindings: [{ title: "Coverage is uneven", finding: "Some regions lack comparable records.", sourceIds: ["source-partial"] }] },
        sources: [{ id: "source-partial", title: "Regional transit records", url: "https://agency.example/transit" }],
      } });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    const taskCard = await screen.findByRole("article", { name: "Research task task-partial" });
    expect(within(taskCard).getByText("Partial results", { selector: "p" })).toBeDefined();
    expect(within(taskCard).getByRole("group", { name: "Partial research report" })).toBeDefined();
    const citation = within(taskCard).getByRole("link", { name: /Regional transit records \(source details\)/ });
    const source = within(taskCard).getAllByRole("link").find((link) => link.getAttribute("href") === "https://agency.example/transit");
    expect(source).toBeDefined();
    expect(citation.getAttribute("href")).toBe(`#${source?.closest("li")?.id}`);
    expect(source?.getAttribute("href")).toBe("https://agency.example/transit");
  });

  it("marks only the service-reported processing stage and shows returned sources", async () => {
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["task-sources"]));
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/research?" || url === "/api/v1/research") return httpResponse(historyResponse([]));
      if (url === "/api/v1/research/task-sources") return httpResponse({ data: {
        id: "task-sources",
        status: "analyzing_evidence",
        progress: { stage: "analyzing_evidence" },
        sources: [{ id: "source-live", title: "Returned source", url: "https://example.test/source" }],
      } });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    const taskCard = await screen.findByRole("article", { name: "Research task task-sources" });
    const workflow = within(taskCard).getByRole("group", { name: "Research workflow stages" });
    expect(within(workflow).getAllByRole("listitem").find((step) => step.getAttribute("aria-current") === "step")?.textContent).toContain("Analyze evidence");
    expect(within(workflow).getAllByText("Stage not reported as current")).toHaveLength(2);
    expect(within(taskCard).getByRole("heading", { name: "Sources returned by the service" })).toBeDefined();
    expect(within(taskCard).getByRole("link", { name: "Returned source" }).getAttribute("href")).toBe("https://example.test/source");
    expect(within(taskCard).queryByRole("progressbar")).toBeNull();
  });

  it("hides backend failure diagnostics and retries only when advertised", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["task-failed"]));
    let detail: unknown = { id: "task-failed", status: "failed", failure: { message: "The source provider timed out." }, actions: { retry: true, cancel: false } };
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/research?" || url === "/api/v1/research") return httpResponse(historyResponse([]));
      if (init?.method === "POST" && url.endsWith("/retry")) {
        detail = { id: "task-failed", status: "queued", actions: { retry: false, cancel: false } };
        return httpResponse({ data: detail }, 202);
      }
      if (url === "/api/v1/research/task-failed") return httpResponse({ data: detail });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    const taskCard = await screen.findByRole("article", { name: "Research task task-failed" });
    expect(within(taskCard).getByText("The research service reported a failure. Sensitive diagnostic details are not available here.")).toBeDefined();
    expect(within(taskCard).queryByText("The source provider timed out.")).toBeNull();
    expect(within(taskCard).queryByRole("progressbar")).toBeNull();
    await user.click(within(taskCard).getByRole("button", { name: "Retry research" }));
    expect(await within(taskCard).findByText("Queued", { selector: "p" })).toBeDefined();
    expect(within(taskCard).queryByRole("progressbar")).toBeNull();
    expect(fetchMock.mock.calls.some(([input, init]) => input === "/api/v1/research/task-failed/retry" && init?.method === "POST")).toBe(true);
  });

  it("restores tracked task IDs after leaving and returning to the page", async () => {
    window.sessionStorage.removeItem("brintellio.research.tracked-task-ids");
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/research?" || url === "/api/v1/research") return httpResponse(historyResponse([]));
      if (url === "/api/v1/research/task-return") return httpResponse({ data: { id: "task-return", status: "queued" } });
      return httpResponse({ error: {} }, 404);
    });
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["task-return"]));
    const firstVisit = render(<ResearchDashboard />);
    expect(await screen.findByRole("article", { name: "Research task task-return" })).toBeDefined();
    firstVisit.unmount();

    render(<ResearchDashboard />);
    expect(await screen.findByRole("article", { name: "Research task task-return" })).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => input === "/api/v1/research/task-return")).toHaveLength(2));
  });

  it("opens a completed report from history and focuses the follow-up question field", async () => {
    const user = userEvent.setup();
    const task = { id: "task-complete", question: "What changed in regional transit funding?", status: "completed", createdAt: "2026-12-01T10:00:00.000Z", projectName: null };
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/research?") return httpResponse(historyResponse([task]));
      if (url === "/api/v1/research/task-complete") return httpResponse({ data: {
        id: task.id,
        question: task.question,
        status: "completed",
        report: { executiveSummary: "The returned report summary.", mainFindings: [{ title: "Funding changed", finding: "Allocations increased.", sourceIds: ["source-1"] }] },
        sources: [{ id: "source-1", title: "Agency budget", url: "https://agency.example/budget", publishedAt: "2026-11-20T00:00:00Z" }],
      } });
      return httpResponse({ error: {} }, 404);
    });
    render(<ResearchDashboard />);

    await user.click(await screen.findByRole("button", { name: "View report" }));
    expect(await screen.findByRole("heading", { name: "Funding changed" })).toBeDefined();
    expect(screen.getAllByRole("heading", { name: task.question })).toHaveLength(3);
    const sourceLink = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "https://agency.example/budget");
    expect(sourceLink).toBeDefined();
    expect(screen.getByRole("link", { name: /\[1\] Agency budget \(source details\)/ }).getAttribute("href")).toBe(`#${sourceLink?.closest("li")?.id}`);

    await user.click(screen.getByRole("button", { name: "Write a follow-up research question" }));
    expect(screen.getByPlaceholderText("What question should the research investigate?")).toBe(document.activeElement);
  });

  it("rejects unsafe IDs from storage, initial input, history, and submission without changing the question", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/?taskId=..");
    window.sessionStorage.setItem("brintellio.research.tracked-task-ids", JSON.stringify(["..", "bad\nvalue", "safe"]));
    const fetchMock = installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ taskId: "..", status: "queued" }, 202);
      if (String(input).startsWith("/api/v1/research?")) return httpResponse(historyResponse([
        { id: ".", question: "Unsafe history", status: "completed", createdAt: "2026-12-01T10:00:00Z" },
      ]));
      return httpResponse({ data: { id: "safe", status: "completed" } });
    });
    render(<ResearchDashboard initialTaskId=".." />);
    expect(await screen.findByRole("article", { name: "Research task safe" })).toBeDefined();
    expect(screen.queryByText("Unsafe history")).toBeNull();
    const question = screen.getByPlaceholderText("What question should the research investigate?") as HTMLTextAreaElement;
    await user.type(question, "How has public transit investment changed?");
    await user.click(screen.getByRole("button", { name: "Submit research" }));
    expect((await screen.findByRole("alert")).textContent).toContain("required accepted-task response");
    expect(question.value).toBe("How has public transit investment changed?");
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual(expect.not.arrayContaining(["/api/v1/research/..", "/api/v1/research/."]));
  });

  it("preserves opaque accepted IDs and current URL and form edits while submission is pending", async () => {
    let resolveSubmission!: (response: unknown) => void;
    const pending = new Promise<unknown>((resolve) => { resolveSubmission = resolve; });
    const fetchMock = installFetch(async (input, init) => {
      if (init?.method === "POST") return pending;
      if (String(input).startsWith("/api/v1/research?")) return httpResponse(historyResponse([]));
      return httpResponse({ data: { id: " task/one ", status: "completed" } });
    });
    render(<ResearchDashboard />);
    const question = screen.getByPlaceholderText("What question should the research investigate?") as HTMLTextAreaElement;
    fireEvent.change(question, { target: { value: "How has public transit investment changed?" } });
    fireEvent.submit(screen.getByRole("form", { name: "New research form" }));
    fireEvent.change(question, { target: { value: "An edited question while waiting" } });
    window.history.replaceState(null, "", "/?q=latest");
    await act(async () => { resolveSubmission(httpResponse({ taskId: " task/one ", status: "queued" }, 202)); });
    expect(new URLSearchParams(window.location.search).get("taskId")).toBe(" task/one ");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("latest");
    expect(question.value).toBe("An edited question while waiting");
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/research/%20task%2Fone%20")).toBe(true));
  });

  it("keeps a later history selection when a pending research submission is accepted", async () => {
    const user = userEvent.setup();
    let resolveSubmission!: (response: unknown) => void;
    const pending = new Promise<unknown>((resolve) => { resolveSubmission = resolve; });
    const historyTask = { id: "history-task", question: "A previously researched question", status: "failed", createdAt: "2026-12-01T10:00:00Z" };
    installFetch(async (input, init) => {
      if (init?.method === "POST") return pending;
      if (String(input).startsWith("/api/v1/research?")) return httpResponse(historyResponse([historyTask]));
      const id = String(input).split("/").at(-1);
      return httpResponse({ data: { id, status: "failed" } });
    });
    render(<ResearchDashboard />);
    await screen.findByText(historyTask.question);
    const question = screen.getByPlaceholderText("What question should the research investigate?");
    await user.type(question, "How has public transit investment changed?");
    await user.click(screen.getByRole("button", { name: "Submit research" }));
    expect(document.activeElement).toBe(question);

    await user.click(within(screen.getByText(historyTask.question).closest("li") as HTMLElement).getByRole("button", { name: "View task" }));
    expect(await screen.findByRole("article", { name: "Research task history-task" })).toBeDefined();
    await act(async () => resolveSubmission(httpResponse({ taskId: "new-task", status: "queued" }, 202)));

    expect(new URLSearchParams(window.location.search).get("taskId")).toBe("history-task");
    expect(screen.getByRole("article", { name: "Research task history-task" })).toBeDefined();
    expect(await screen.findByText(/Research request accepted by the service/)).toBeDefined();
    expect(await screen.findByRole("article", { name: "Research task new-task" })).toBeDefined();
  });

  it("deduplicates history pages and restores selected failed or cancelled tasks from URL navigation", async () => {
    const user = userEvent.setup();
    const failed = { id: "failed-task", question: "Failed question", status: "failed", createdAt: "2026-12-01T10:00:00Z" };
    const cancelled = { ...failed, id: "cancelled-task", question: "Cancelled question", status: "cancelled" };
    installFetch(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/v1/research?")) return httpResponse(url.includes("cursor=next") ? historyResponse([failed, cancelled, cancelled]) : historyResponse([failed, failed], "next"));
      const id = url.endsWith("failed-task") ? "failed-task" : "cancelled-task";
      return httpResponse({ data: { id, status: id === "failed-task" ? "failed" : "cancelled", actions: { retry: true } } });
    });
    const visit = render(<ResearchDashboard />);
    await user.click(await screen.findByRole("button", { name: "Load more research" }));
    expect(await screen.findByText("Cancelled question")).toBeDefined();
    expect(screen.getAllByText("Failed question")).toHaveLength(1);
    await user.click(within(screen.getByText("Failed question").closest("li") as HTMLElement).getByRole("button", { name: "View task" }));
    expect(new URLSearchParams(window.location.search).get("taskId")).toBe("failed-task");
    expect(await screen.findByRole("button", { name: "Retry research" })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("article", { name: "Research task failed-task" }));
    await user.click(within(screen.getByText("Cancelled question").closest("li") as HTMLElement).getByRole("button", { name: "View task" }));
    expect(new URLSearchParams(window.location.search).get("taskId")).toBe("cancelled-task");
    expect(await screen.findByRole("article", { name: "Research task cancelled-task" })).toBeDefined();
    expect(screen.queryByRole("article", { name: "Research task failed-task" })).toBeNull();
    window.history.back();
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("taskId")).toBe("failed-task"));
    expect(await screen.findByRole("article", { name: "Research task failed-task" })).toBeDefined();
    expect(screen.queryByRole("article", { name: "Research task cancelled-task" })).toBeNull();
    visit.unmount();
    render(<ResearchDashboard />);
    expect(await screen.findByRole("article", { name: "Research task failed-task" })).toBeDefined();
    expect(screen.getAllByRole("article", { name: "Research task failed-task" })).toHaveLength(1);
  });

  it("ignores a stale history response after filters change", async () => {
    let resolveOld!: (response: unknown) => void;
    const old = new Promise<unknown>((resolve) => { resolveOld = resolve; });
    installFetch(async (input) => String(input).includes("q=new") ? httpResponse(historyResponse([{ id: "new", question: "New history", status: "completed", createdAt: "2026-12-01T10:00:00Z" }])) : old);
    render(<ResearchDashboard />);
    act(() => { window.history.replaceState(null, "", "/?q=new"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(await screen.findByText("New history")).toBeDefined();
    await act(async () => { resolveOld(httpResponse(historyResponse([{ id: "old", question: "Old history", status: "completed", createdAt: "2026-12-01T10:00:00Z" }]))); });
    expect(screen.queryByText("Old history")).toBeNull();
  });
});
