import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { VerifyWorkspace as Workspace } from "./verify-workspace";

function VerifyWorkspace() { return <Workspace submissionAvailable />; }

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("Verify workspace", () => {
  it("does not report empty mocked history when another page is available", async () => {
    installFetch(async () => httpResponse({ data: { items: [] }, page: { nextCursor: "next" } }));
    render(<Workspace />);
    expect(await screen.findByRole("button", { name: "Load more history" })).toBeDefined();
    expect(screen.queryByText("The service returned no verification history.")).toBeNull();
  });
  it("keeps the claim editable and rejects form submission before capability is verified", async () => {
    const fetchMock = installFetch(async () => httpResponse({ data: { items: [] }, page: { nextCursor: null } }));
    render(<Workspace />);
    await screen.findByText("The service returned no verification history.");
    const claim = screen.getByLabelText<HTMLTextAreaElement>("Claim to verify");
    fireEvent.change(claim, { target: { value: "A draft claim that must not be sent" } });
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Submit for verification" });
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.form!);
    expect(claim.value).toBe("A draft claim that must not be sent");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
  it("restores an opaque task ID from the URL after remount", async () => {
    const id = "task/%2F";
    window.history.replaceState(null, "", `/app/verify?view=detail&taskId=${encodeURIComponent(id)}`);
    const fetchMock = installFetch(async (input) => String(input) === "/api/v1/verify" ? httpResponse({ data: { items: [] }, page: { nextCursor: null } }) : httpResponse({ data: { id, claim: "A service-returned claim.", status: "completed", result: { evidence: [], sources: [] } } }));
    const first = render(<VerifyWorkspace />);
    expect(await screen.findByRole("article", { name: `Verification task ${id}` })).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/verify/task%2F%252F")).toBe(true);
    first.unmount();
    render(<VerifyWorkspace />);
    expect(await screen.findByRole("article", { name: `Verification task ${id}` })).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("taskId")).toBe(id);
    expect(new URLSearchParams(window.location.search).get("view")).toBe("detail");
  });

  it("does not use a previous task's claim for a different URL-selected task", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => {
      if (String(input) === "/api/v1/verify") return httpResponse({ data: { items: [{ id: "first", claim: "The first claim", status: "completed", createdAt: "2026-03-01T10:00:00Z" }] }, page: { nextCursor: null } });
      if (String(input).endsWith("/first")) return httpResponse({ data: { id: "first", status: "completed", result: { evidence: [], sources: [] } } });
      return httpResponse({ data: { id: "second", status: "completed", result: { evidence: [], sources: [] } } });
    });
    render(<VerifyWorkspace />);
    await user.click(await screen.findByRole("button", { name: "View verification" }));
    expect(await screen.findByRole("article", { name: "Verification task first" })).toBeDefined();
    await act(async () => { window.history.pushState(null, "", "/app/verify?taskId=second"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect((await screen.findByRole("alert")).textContent).toContain("unreadable or unavailable");
    expect(screen.queryByRole("article", { name: "Verification task second" })).toBeNull();
    expect(screen.queryByRole("article", { name: "Verification task first" })).toBeNull();
  });

  it("recovers a URL-selected task's missing claim from matching history arriving later", async () => {
    const history = deferred();
    window.history.replaceState(null, "", "/app/verify?taskId=selected");
    const fetchMock = installFetch(async (input) => String(input) === "/api/v1/verify"
      ? history.promise
      : httpResponse({ data: { id: "selected", status: "completed", result: { evidence: [], sources: [] } } }));
    render(<VerifyWorkspace />);
    expect(await screen.findByText(/unreadable or unavailable response/)).toBeDefined();
    await act(async () => history.resolve(httpResponse({ data: { items: [
      { id: "other", claim: "A different history claim", status: "completed", createdAt: "2026-03-01T10:00:00Z" },
      { id: "selected", claim: "The matching history claim", status: "completed", createdAt: "2026-03-01T10:00:00Z" },
    ] }, page: { nextCursor: null } })));
    const result = await screen.findByRole("article", { name: "Verification task selected" });
    expect(within(result).getByRole("heading", { name: "The matching history claim" })).toBeDefined();
    expect(within(result).queryByText("A different history claim")).toBeNull();
    expect(screen.queryByText(/unreadable or unavailable response/)).toBeNull();
    expect(fetchMock.mock.calls.filter(([input]) => input === "/api/v1/verify/selected").length).toBeGreaterThanOrEqual(2);
  });

  it("retains a later history selection when a pending verification is accepted", async () => {
    const pending = deferred();
    const user = userEvent.setup();
    const historyTask = { id: "history-task", claim: "A previously verified claim", status: "completed", createdAt: "2026-03-01T10:00:00Z" };
    const fetchMock = installFetch(async (input, init) => {
      if (init?.method === "POST") return pending.promise;
      if (String(input) === "/api/v1/verify") return httpResponse({ data: { items: [historyTask] }, page: { nextCursor: null } });
      const id = String(input).split("/").at(-1);
      return httpResponse({ data: { id, status: "completed", result: { evidence: [], sources: [] } } });
    });
    render(<VerifyWorkspace />);
    await screen.findByText(historyTask.claim);
    const field = screen.getByLabelText("Claim to verify");
    await user.type(field, "A newly submitted claim.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(document.activeElement).toBe(field);
    await user.click(within(screen.getByText(historyTask.claim).closest("li") as HTMLElement).getByRole("button", { name: "View verification" }));
    expect(await screen.findByRole("article", { name: "Verification task history-task" })).toBeDefined();
    await act(async () => pending.resolve(httpResponse({ data: { taskId: "new-task", status: "queued" } }, 202)));

    expect(new URLSearchParams(window.location.search).get("taskId")).toBe("history-task");
    expect(screen.getByRole("article", { name: "Verification task history-task" })).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/verify/new-task")).toBe(false);
    await user.click(screen.getByRole("button", { name: "View accepted task" }));
    const accepted = await screen.findByRole("article", { name: "Verification task new-task" });
    expect(within(accepted).getByRole("heading", { name: "A newly submitted claim." })).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("taskId")).toBe("new-task");
  });

  it("does not start a task from a malformed accepted response", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => init?.method === "POST" ? httpResponse({ data: { taskId: "unknown", status: "completed" } }, 202) : httpResponse({ data: { items: [] }, page: { nextCursor: null } }));
    render(<VerifyWorkspace />);
    await user.type(screen.getByLabelText("Claim to verify"), "A claim that requires evidence review.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(await screen.findByText(/submission outcome could not be confirmed/)).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/unknown"))).toBe(false);
    expect(screen.queryByRole("article", { name: "Verification task unknown" })).toBeNull();
  });

  it("validates a claim and reports the unavailable service without inventing a result", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<VerifyWorkspace />);

    await screen.findByText(/Verification history is not available/);
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(screen.getByRole("alert").textContent).toContain("between 10 and 2,000 characters");
    expect(document.activeElement).toBe(screen.getByLabelText("Claim to verify"));
    expect(screen.getByLabelText("Claim to verify").getAttribute("aria-invalid")).toBe("true");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Claim to verify"), "A specific claim that needs evidence review.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(await screen.findByText(/endpoint is unavailable/)).toBeDefined();
    expect(screen.queryByText(/Service-reported assessment/)).toBeNull();
    expect(fetchMock.mock.calls.some(([input, init]) => input === "/api/v1/verify" && init?.method === "POST")).toBe(true);
  });

  it("submits a claim and distinguishes returned supporting, conflicting, and insufficient evidence", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/verify" && !init?.method) return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
      if (String(input) === "/api/v1/verify" && init?.method === "POST") return httpResponse({ data: { taskId: "verify-1", status: "queued" } }, 202);
      if (String(input) === "/api/v1/verify/verify-1") return httpResponse({ data: {
        id: "verify-1",
        status: "completed_with_limitations",
        result: {
          assessment: "mixed",
          confidence: "low",
          confidenceMethod: "Based on one independent evidence source; not a probability.",
          summary: "The returned evidence is mixed.",
          evidence: [
            { kind: "supporting", statement: "A source provides partial support.", quality: "Primary material", sourceIds: ["source-1"] },
            { kind: "conflicting", statement: "Another source challenges the claim.", sourceIds: ["source-2"] },
            { kind: "insufficient", statement: "The record does not cover the full period." },
          ],
          sources: [
            { id: "source-1", title: "Public dataset", url: "https://data.example/report", publishedAt: "2026-05-01T00:00:00Z", retrievedAt: "2026-05-02T00:00:00Z", quality: "Primary" },
            { id: "source-2", title: "Independent review", url: "https://review.example/report" },
          ],
          uncertainty: ["Coverage is incomplete."],
          limitations: ["Only returned material was reviewed."],
        },
      } });
      return httpResponse({ error: {} }, 404);
    });
    render(<VerifyWorkspace />);

    await user.type(screen.getByLabelText("Claim to verify"), "A specific statement to check against evidence.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));

    const result = await screen.findByRole("article", { name: "Verification task verify-1" });
    expect(within(result).getByText("Evidence is mixed")).toBeDefined();
    expect(within(result).getByText("Service-provided summary")).toBeDefined();
    expect(within(result).getByText(/not an absolute truth verdict/)).toBeDefined();
    expect(within(result).getByText(/No confidence score is inferred/)).toBeDefined();
    expect(within(result).getByText("Low evidence coverage")).toBeDefined();
    expect(within(result).getByText(/Based on one independent evidence source/)).toBeDefined();
    expect(within(result).getByRole("region", { name: "Supporting evidence" }).textContent).toContain("A source provides partial support.");
    expect(within(result).getByRole("region", { name: "Conflicting evidence" }).textContent).toContain("Another source challenges the claim.");
    expect(within(result).getByRole("region", { name: "Insufficient information" }).textContent).toContain("does not cover the full period");
    expect(within(result).getAllByRole("link", { name: "Public dataset" })[0].getAttribute("href")).toBe("https://data.example/report");
    expect(within(result).getByText("May 1, 2026")).toBeDefined();
    expect(within(result).getByText("May 2, 2026")).toBeDefined();
    expect(within(result).getByText("Primary material")).toBeDefined();
    expect(within(result).getByText("Coverage is incomplete.")).toBeDefined();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ claim: "A specific statement to check against evidence." });
    expect(new Headers(postCall?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("keeps missing evidence and omitted uncertainty explicitly non-conclusive", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/verify" && !init?.method) return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
      if (String(input) === "/api/v1/verify" && init?.method === "POST") return httpResponse({ data: { taskId: "verify-empty", status: "queued" } }, 202);
      if (String(input) === "/api/v1/verify/verify-empty") return httpResponse({ data: { id: "verify-empty", status: "completed", claim: "A claim with very little available coverage.", result: { assessment: "insufficient_information", summary: "The supplied material did not settle this claim.", evidence: [], sources: [] } } });
      return httpResponse({ error: {} }, 404);
    });
    render(<VerifyWorkspace />);

    await user.type(screen.getByLabelText("Claim to verify"), "A claim with very little available coverage.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    const result = await screen.findByRole("article", { name: "Verification task verify-empty" });
    expect(within(result).getByText(/No usable evidence details are shown/)).toBeDefined();
    expect(within(result).queryByRole("region", { name: "Supporting evidence" })).toBeNull();
    expect(within(result).queryByRole("region", { name: "Conflicting evidence" })).toBeNull();
    expect(within(result).getByText("No usable uncertainty details are shown. This does not establish that uncertainty is absent.")).toBeDefined();
    expect(within(result).getByText(/No source links are shown/)).toBeDefined();
  });

  it("loads and opens a service-provided history item", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/verify") return httpResponse({ data: { items: [{ id: "verify-history", claim: "A claim from actual history.", status: "completed", createdAt: "2026-03-01T00:00:00Z" }] }, page: { nextCursor: null } });
      if (String(input) === "/api/v1/verify/verify-history") return httpResponse({ data: { id: "verify-history", status: "completed", result: { assessment: "insufficient_information", evidence: [], sources: [] } } });
      return httpResponse({ error: {} }, 404);
    });
    render(<VerifyWorkspace />);

    const item = await screen.findByText("A claim from actual history.");
    await user.click(within(item.closest("li") as HTMLElement).getByRole("button", { name: "View verification" }));
    expect(await screen.findByText("Insufficient information")).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/verify/verify-history")).toBe(true);
  });

  it("reports incomplete evidence and unresolved references on the affected item", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { taskId: "partial", status: "queued" } }, 202);
      if (String(input).endsWith("/partial")) return httpResponse({ id: "partial", status: "completed", result: {
        assessment: "unknown", evidence: [{ kind: "supporting", statement: "Reported evidence", sourceIds: ["bad", "missing"] }, { kind: "unknown", statement: "Discarded" }],
        sources: [{ id: "bad", title: "Bad link", url: "javascript:alert(1)" }],
      } });
      return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    await user.type(screen.getByLabelText("Claim to verify"), "A claim needing examination.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    const result = await screen.findByRole("article", { name: "Verification task partial" });
    expect(within(result).getByText(/unrecognized kind/)).toBeDefined();
    expect(within(result).getByText(/Source records were missing or could not be used/)).toBeDefined();
    expect(within(result).getByText(/2 references could not be resolved/)).toBeDefined();
    expect(within(result).getByText("Assessment unavailable or unrecognized")).toBeDefined();
    expect(within(result).queryByRole("link", { name: "Bad link" })).toBeNull();
    expect(within(result).getAllByText(/coverage is unknown/).length).toBeGreaterThan(0);
  });

  it("preserves edits made during submission and rejects a mismatched task response", async () => {
    const pending = deferred();
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (init?.method === "POST") return pending.promise;
      if (String(input).endsWith("/selected")) return httpResponse({ id: "other", status: "completed", claim: "Wrong task", result: { assessment: "supported" } });
      return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    const field = screen.getByLabelText("Claim to verify") as HTMLTextAreaElement;
    await user.type(field, "A submitted claim to verify.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    await user.type(field, " New edits.");
    await act(async () => pending.resolve(httpResponse({ data: { taskId: "selected", status: "queued" } }, 202)));
    expect(field.value).toBe("A submitted claim to verify. New edits.");
    expect(await screen.findByText(/unreadable or unavailable response/)).toBeDefined();
    expect(screen.queryByText("Wrong task")).toBeNull();
  });

  it("reports ambiguous submission outcomes and reuses the key on retry", async () => {
    const user = userEvent.setup();
    let count = 0;
    const fetchMock = installFetch(async (_input, init) => {
      if (init?.method === "POST") {
        count += 1;
        if (count === 1) return httpResponse({ data: {} }, 202);
        throw new Error("network failure");
      }
      return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    await user.type(screen.getByLabelText("Claim to verify"), "A claim with an uncertain submission.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(await screen.findByText(/A task may have been created/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(2);
    expect(new Headers(posts[0][1]?.headers).get("Idempotency-Key")).toBe(new Headers(posts[1][1]?.headers).get("Idempotency-Key"));
    expect(screen.getByText(/A task may have been created/)).toBeDefined();
  });

  it("polls a queued task and announces completion after keyboard submission", async () => {
    const user = userEvent.setup();
    let taskCalls = 0;
    installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { taskId: "poll", status: "queued" } }, 202);
      if (String(input).endsWith("/poll")) {
        taskCalls += 1;
        return httpResponse({ id: "poll", status: taskCalls === 1 ? "queued" : "completed", result: { evidence: [], sources: [] } });
      }
      return httpResponse({ data: { items: [] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    const field = screen.getByLabelText("Claim to verify");
    await user.type(field, "A claim to check by keyboard.");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Submit for verification" }));
    await user.keyboard("{Enter}");
    await screen.findByText(/Verification is queued/);
    await screen.findByText("Verification task poll is completed.", {}, { timeout: 7000 });
    expect(taskCalls).toBe(2);
    expect(screen.getByText("Verification task poll is completed.").getAttribute("role")).toBe("status");
  }, 10000);

  it("ignores a stale load-more response after refreshing history", async () => {
    const more = deferred();
    const user = userEvent.setup();
    let historyCalls = 0;
    const entry = (id: string, claim: string) => ({ id, claim, status: "completed", createdAt: "2026-01-01T00:00:00Z" });
    installFetch(async (input) => {
      if (String(input).includes("?cursor=")) return more.promise;
      historyCalls += 1;
      return historyCalls === 1
        ? httpResponse({ data: { items: [entry("old", "Old history item")] }, page: { nextCursor: "old-cursor" } })
        : httpResponse({ data: { items: [entry("new", "Fresh history item")] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    await screen.findByText("Old history item");
    await user.click(screen.getByRole("button", { name: "Load more history" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("Fresh history item");
    await act(async () => more.resolve(httpResponse({ data: { items: [entry("stale", "Stale history item")] }, page: { nextCursor: "stale-cursor" } })));
    expect(screen.queryByText("Stale history item")).toBeNull();
    expect(screen.queryByRole("button", { name: "Load more history" })).toBeNull();
  });

  it("ignores an older history response after submission triggers a refresh", async () => {
    const oldHistory = deferred();
    const user = userEvent.setup();
    let historyCalls = 0;
    installFetch(async (input, init) => {
      if (init?.method === "POST") return httpResponse({ data: { taskId: "failed", status: "queued" } }, 202);
      if (String(input).endsWith("/failed")) return httpResponse({ id: "failed", status: "failed" });
      historyCalls += 1;
      return historyCalls === 1 ? oldHistory.promise : httpResponse({ data: { items: [{ id: "new", claim: "Fresh entry", status: "failed", createdAt: "2026-01-01T00:00:00Z" }] }, page: { nextCursor: null } });
    });
    render(<VerifyWorkspace />);
    await user.type(screen.getByLabelText("Claim to verify"), "A claim that may fail verification.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    await screen.findByText("Fresh entry");
    expect(await screen.findByText("The verification service reported that this task failed.")).toBeDefined();
    expect(screen.getByText("Verification task failed is failed.").getAttribute("role")).toBe("status");
    await act(async () => oldHistory.resolve(httpResponse({ data: { items: [{ id: "old", claim: "Stale entry", status: "completed", createdAt: "2026-01-01T00:00:00Z" }] }, page: { nextCursor: null } })));
    expect(screen.queryByText("Stale entry")).toBeNull();
    expect(screen.getByText("Fresh entry")).toBeDefined();
  });
});
