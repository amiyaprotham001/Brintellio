import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextualActionMenu } from "./contextual-action-menu";

afterEach(cleanup);

describe("contextual action menu", () => {
  it("supports disabled actions and keyboard selection through the shared menu primitive", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ContextualActionMenu
        label="Document actions"
        actions={[
          { id: "future", label: "Export", onSelect: vi.fn(), disabled: true },
          { id: "rename", label: "Rename", onSelect },
        ]}
      />,
    );

    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("menuitem", { name: "Export" }).getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("does not render an empty contextual menu trigger", () => {
    const { container } = render(<ContextualActionMenu actions={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
