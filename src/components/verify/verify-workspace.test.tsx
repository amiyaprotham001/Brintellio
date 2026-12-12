import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerifyWorkspace } from "./verify-workspace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Verify workspace", () => {
  it("validates a claim and reports the unavailable service without inventing a result", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<VerifyWorkspace />);

    await screen.findByText(/Verification history is not available/);
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(screen.getByRole("alert").textContent).toContain("between 10 and 2,000 characters");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.type(screen.getByLabelText("Claim to verify"), "A specific claim that needs evidence review.");
    await user.click(screen.getByRole("button", { name: "Submit for verification" }));
    expect(await screen.findByText(/No verification task was created/)).toBeDefined();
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
    expect(within(result).getByText("Service-provided summary; AI-generation provenance was not returned.")).toBeDefined();
    expect(within(result).getByText(/not an absolute truth verdict/)).toBeDefined();
    expect(within(result).getByText(/provides no confidence score/)).toBeDefined();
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

  it("keeps empty evidence groups and omitted uncertainty explicitly non-conclusive", async () => {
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
    expect(within(result).getAllByText("The service returned no items for this group. That does not establish that such evidence does not exist.")).toHaveLength(3);
    expect(within(result).getByText("The service did not report specific uncertainty. This does not establish that uncertainty is absent.")).toBeDefined();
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
    expect(await screen.findAllByText("Insufficient information")).toHaveLength(2);
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/verify/verify-history")).toBe(true);
  });
});
