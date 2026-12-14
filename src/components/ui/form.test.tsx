import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "./button";
import { ConfirmationDialog } from "./confirmation-dialog";
import { EmptyState, UnavailableState } from "./empty-state";
import { ErrorState } from "./error-state";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "./form";
import { FormSubmitButton, FormSuccess } from "./form-feedback";
import { Input } from "./input";
import { Skeleton } from "./skeleton";

afterEach(cleanup);

const profileSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

function ProfileForm({ onSubmit = vi.fn(), controlId, includeDescription = true }: {
  onSubmit?: (values: z.infer<typeof profileSchema>) => void;
  controlId?: string;
  includeDescription?: boolean;
}) {
  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: { email: "" },
  });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email address</FormLabel>
              <FormControl id={controlId}><Input id="overridden-child-id" aria-describedby="extra-email-hint" type="email" autoComplete="email" {...field} /></FormControl>
              {includeDescription && <FormDescription>Use the address where we can reach you.</FormDescription>}
              <span id="extra-email-hint" className="sr-only">Additional email hint.</span>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormSubmitButton>Save changes</FormSubmitButton>
      </form>
    </Form>
  );
}

describe("reusable form patterns", () => {
  it("connects Zod validation errors to the input and announces them accessibly", async () => {
    const user = userEvent.setup();
    render(<ProfileForm />);

    const input = screen.getByRole("textbox", { name: "Email address" });
    expect(input.id).not.toBe("overridden-child-id");
    expect(screen.getByLabelText("Email address")).toBe(input);
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    const message = await screen.findByRole("alert");
    expect(message.textContent).toBe("Enter a valid email address.");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toContain(message.id);
    expect(input.getAttribute("aria-describedby")).toContain("description");
    expect(input.getAttribute("aria-describedby")).toContain("extra-email-hint");
    expect(screen.getByText("Use the address where we can reach you.")).toBeDefined();
  });

  it("submits validated values without inventing an application action", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ProfileForm onSubmit={onSubmit} />);

    await user.type(screen.getByRole("textbox", { name: "Email address" }), "person@example.com");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ email: "person@example.com" }, expect.anything()));
  });

  it("connects an explicit control ID and omits a missing description", async () => {
    render(<ProfileForm controlId="custom-email" includeDescription={false} />);
    const input = await screen.findByRole("textbox", { name: "Email address" });
    expect(input.id).toBe("custom-email");
    expect(screen.getByText("Email address").getAttribute("for")).toBe("custom-email");
    expect(input.getAttribute("aria-describedby")).toBe("extra-email-hint");
    expect(screen.queryByText("Use the address where we can reach you.")).toBeNull();
  });

  it("communicates a pending submit state and a successful result", () => {
    render(<>
      <FormSubmitButton isLoading>Save changes</FormSubmitButton>
      <FormSuccess>Your changes have been saved.</FormSuccess>
    </>);

    const button = screen.getByRole("button", { name: "Saving..." });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Your changes have been saved.");
  });

  it("uses the existing accessible empty, error, and loading patterns", () => {
    render(<>
      <EmptyState title="No saved items" description="Saved items will appear here." />
      <ErrorState title="Items could not be loaded" description="Try again in a moment." />
      <Skeleton data-testid="loading-skeleton" />
    </>);

    expect(screen.getByRole("region", { name: "No saved items" })).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("Items could not be loaded");
    expect(screen.getByTestId("loading-skeleton").getAttribute("aria-hidden")).toBe("true");
  });

  it("distinguishes compact unavailable and error states from empty results", () => {
    render(<>
      <UnavailableState variant="compact" title="Search unavailable" description="The search service is not connected." />
      <ErrorState variant="compact" title="Search failed" description="Try again." />
    </>);
    expect(screen.getByRole("region", { name: "Search unavailable" }).textContent).toContain("not connected");
    expect(screen.getByRole("region", { name: "Search unavailable" }).className).toContain("border-y");
    expect(screen.getByRole("alert").textContent).toContain("Search failed");
    expect(screen.getByRole("alert").className).toContain("border-y");
  });
});

describe("confirmation dialog", () => {
  it("only runs the supplied action after explicit confirmation", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmationDialog
        trigger={<Button type="button" variant="outline">Delete item</Button>}
        title="Delete saved item?"
        description="This removes the item from your saved list."
        confirmLabel="Delete"
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete item" }));
    expect(screen.getByRole("dialog", { name: "Delete saved item?" })).toBeDefined();
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes without running the action when canceled", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ConfirmationDialog
        trigger={<Button type="button">Delete item</Button>}
        title="Delete saved item?"
        description="This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete item" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("toast notifications", () => {
  it("provides clear default and caller-supplied success and error messages", async () => {
    const { notifyError, notifySuccess } = await import("./notifications");
    const { toast } = await import("sonner");

    notifySuccess();
    notifyError("We could not save your changes. Try again.");

    expect(toast.success).toHaveBeenCalledWith("Your changes have been saved.");
    expect(toast.error).toHaveBeenCalledWith("We could not save your changes. Try again.");
  });
});
