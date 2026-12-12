import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResearchTaskProgress } from "./research-task-progress";

afterEach(() => {
  cleanup();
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
    vi.stubGlobal("fetch", fetchMock);
    render(<ResearchTaskProgress taskId="task-42" onFollowUp={vi.fn()} />);

    expect((await screen.findByRole("alert")).textContent).toContain("denied access");
    expect(screen.getByRole("button", { name: "Refresh status" })).toBeDefined();
    expect(screen.queryByRole("status", { name: "Loading task status" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(await screen.findByLabelText("Research status: Completed")).toBeDefined();
    expect(attempts).toBe(2);
  });
});
