import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ResearchPage from "./page";

vi.mock("@/components/research/research-dashboard", () => ({
  ResearchDashboard: ({ initialTaskId }: { initialTaskId?: string }) => <p>{initialTaskId ?? "No task"}</p>,
}));
vi.mock("@/lib/api/submission-readiness", () => ({ canSubmitProductTask: async () => false }));
afterEach(cleanup);

describe("research task deep links", () => {
  it.each(["task/1", "task 2", "গবেষণা-1"])("preserves the transport-safe task ID %s", async (taskId) => {
    render(await ResearchPage({ searchParams: Promise.resolve({ taskId }) }));
    expect(screen.getByText(taskId)).toBeDefined();
  });

  it.each([" ", ".", "..", "a".repeat(201), "bad\u0000id", "\ud800"])("rejects an unnavigable task ID", async (taskId) => {
    render(await ResearchPage({ searchParams: Promise.resolve({ taskId }) }));
    expect(screen.getByText("No task")).toBeDefined();
  });
});
