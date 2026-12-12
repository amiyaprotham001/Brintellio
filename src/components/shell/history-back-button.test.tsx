import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryBackButton } from "./history-back-button";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("history back control", () => {
  it("delegates to browser history without inventing a destination", async () => {
    const user = userEvent.setup();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<HistoryBackButton />);
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(back).toHaveBeenCalledOnce();
  });
});
