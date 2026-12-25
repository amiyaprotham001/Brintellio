import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { ResearchTaskProgress } from "./research-task-progress";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

describe("research task progress", () => {
  it("stops polling on permission denial and lets the user refresh status explicitly", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchMock = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) return httpResponse({}, 403);
      return httpResponse({ data: { id: "task-42", status: "completed", question: "Check this research" } });
    });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    render(<ResearchTaskProgress taskId="task-42" onFollowUp={vi.fn()} />);

    expect((await screen.findByRole("alert")).textContent).toContain("denied access");
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeDefined();
    expect(screen.queryByRole("status", { name: "Loading task status" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(await screen.findByLabelText("Research status: Completed")).toBeDefined();
    expect(attempts).toBe(2);
  });

  it.each([".", "..", "bad\nvalue", "\ud800"])("never requests an invalid task ID %j", async (taskId) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    render(<ResearchTaskProgress taskId={taskId} onFollowUp={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("not valid");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["completed", "completed_with_limitations", "failed", "cancelled"])("does not poll terminal status %s", async (status) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => httpResponse({ data: { id: "task", status } }));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Retry research" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel research" })).toBeNull();
  });

  it("polls an active task until the service reports a terminal state", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "running" } }))
      .mockResolvedValue(httpResponse({ data: { id: "task", status: "completed" } }));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Research status: Completed")).toBeDefined();
  });

  it.each([-1, 101, "50", null])("does not invent a progress value for %j", async (percent) => {
    vi.stubGlobal("fetch", vi.fn(async () => httpResponse({ data: { id: "task", status: "completed", progress: { percent } } })));
    render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />);
    expect(await screen.findByLabelText("Research status: Completed")).toBeDefined();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("removes stale task content and actions when access is denied during polling", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "running", question: "Previously visible question", actions: { cancel: true } } }))
      .mockResolvedValueOnce(httpResponse({}, 403));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    expect(screen.getByRole("button", { name: "Cancel research" })).toBeDefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("alert").textContent).toContain("denied access");
    expect(screen.queryByText("Previously visible question")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel research" })).toBeNull();
  });

  it("ignores an in-flight poll after cancellation returns a terminal task", async () => {
    vi.useFakeTimers();
    let resolvePoll!: (response: unknown) => void;
    const pendingPoll = new Promise<unknown>((resolve) => { resolvePoll = resolve; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "running", actions: { cancel: true } } }))
      .mockReturnValueOnce(pendingPoll)
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "cancelled" } }, 202));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel research" })); });
    await act(async () => { resolvePoll(httpResponse({ data: { id: "task", status: "running", actions: { cancel: true } } })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(screen.getByLabelText("Research status: Cancelled")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("ignores an action response from a previously displayed task", async () => {
    let resolveAction!: (response: unknown) => void;
    const pending = new Promise<unknown>((resolve) => { resolveAction = resolve; });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") return pending;
      const id = String(input).endsWith("first") ? "first" : "second";
      return httpResponse({ data: { id, status: id === "first" ? "failed" : "completed", actions: { retry: id === "first" } } });
    });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const view = render(<ResearchTaskProgress taskId="first" onFollowUp={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry research" }));
    view.rerender(<ResearchTaskProgress taskId="second" onFollowUp={vi.fn()} />);
    expect(await screen.findByLabelText("Research status: Completed")).toBeDefined();
    await act(async () => { resolveAction(httpResponse({ data: { id: "first", status: "queued" } }, 202)); });
    expect(screen.getByLabelText("Research status: Completed")).toBeDefined();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });

  it("reuses the retry idempotency key after an uncertain response", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        attempts += 1;
        return attempts === 1 ? httpResponse({}, 500) : httpResponse({ data: { id: "task", status: "failed", actions: { retry: false } } }, 202);
      }
      return httpResponse({ data: { id: "task", status: "failed", actions: { retry: true } } });
    });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Retry research" }));
    expect(await screen.findByText("The research action could not be confirmed. Refresh status before trying again.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Retry research" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    await user.click(screen.getByRole("button", { name: "Retry research" }));
    await waitFor(() => expect(attempts).toBe(2));
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    const firstKey = new Headers(posts[0][1]?.headers).get("Idempotency-Key");
    expect(firstKey).toBeTruthy();
    expect(new Headers(posts[1][1]?.headers).get("Idempotency-Key")).toBe(firstKey);
  });

  it("retries an initially unknown status and stops when it becomes terminal", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(httpResponse({}, 500))
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "completed" } }));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    expect(screen.getByText("Status unavailable")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("current state is unknown");
    expect(screen.queryByRole("group", { name: "Research workflow stages" })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Research status: Completed")).toBeDefined();
  });

  it("bounds retries when the initial status remains unknown", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => httpResponse({}, 500));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeDefined();
  });

  it.each([401, 403, 404])("does not retry a non-transient initial HTTP %s", async (status) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => httpResponse({}, status));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("cancels an unknown-status retry when the task changes", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).endsWith("first")
      ? httpResponse({}, 500)
      : httpResponse({ data: { id: "second", status: "completed" } }));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<ResearchTaskProgress taskId="first" onFollowUp={vi.fn()} />); });
    await act(async () => { view.rerender(<ResearchTaskProgress taskId="second" onFollowUp={vi.fn()} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText("Research status: Completed")).toBeDefined();
  });

  it("does not restart polling after a terminal status and a failed manual refresh", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(httpResponse({ data: { id: "task", status: "failed", actions: { retry: true } } }))
      .mockResolvedValueOnce(httpResponse({}, 500))
      .mockResolvedValueOnce(httpResponse({}, 500));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    await act(async () => { render(<ResearchTaskProgress taskId="task" onFollowUp={vi.fn()} />); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Retry research" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh status" })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(screen.getByLabelText("Research status: Failed")).toBeDefined();
  });
});
