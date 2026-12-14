import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { FormSubmitButton } from "@/components/ui/form-feedback";
import { AboutPage, ContactPage, LegalStructurePage } from "./information-pages";

afterEach(cleanup);

describe("public information pages", () => {
  it("describes the product direction and its current implementation stage", () => {
    render(<AboutPage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Make room for understanding");
    expect(screen.getByRole("heading", { name: "A product in development." })).toBeDefined();
    expect(screen.getByText(/Account access depends on the deployment/)).toBeDefined();
    expect(screen.getByRole("link", { name: /Explore the product direction/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: /View contact status/ }).getAttribute("href")).toBe("/contact");
  });

  it("validates contact fields and reports that no message was sent", async () => {
    const user = userEvent.setup();
    render(<ContactPage />);

    const name = screen.getByRole("textbox", { name: "Your name" });
    await user.click(screen.getByRole("button", { name: "Validate details (not sent)" }));
    expect(await screen.findByText("Enter at least 2 characters.")).toBeDefined();
    expect(name.getAttribute("aria-invalid")).toBe("true");

    await user.type(name, "Avery Example");
    await user.type(screen.getByRole("textbox", { name: "Email address" }), "avery@example.test");
    await user.type(screen.getByRole("textbox", { name: "Subject" }), "Product question");
    await user.type(screen.getByRole("textbox", { name: "Message" }), "I would like to ask about the product roadmap.");
    await user.click(screen.getByRole("button", { name: "Validate details (not sent)" }));

    expect(await screen.findByText(/Details validated in this browser only/)).toBeDefined();
    expect(screen.queryByText("Your message was sent.")).toBeNull();
    expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("I would like to ask about the product roadmap.");
    expect(screen.getByRole("note").textContent).toMatch(/values stay in this page and are not sent/);
  });

  it("shows the contact validation pending state without implying delivery", () => {
    render(<FormSubmitButton isLoading loadingText="Validating details...">Validate details (not sent)</FormSubmitButton>);
    const button = screen.getByRole("button", { name: /Validating details/ });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.textContent).not.toMatch(/sent|delivered/i);
  });

  it.each([
    ["privacy" as const, "Privacy policy unavailable.", "Terms status"],
    ["terms" as const, "Terms of service unavailable.", "Privacy status"],
  ])("presents the %s page as an unavailable status", (kind, title, relatedLabel) => {
    render(<LegalStructurePage kind={kind} />);

    expect(screen.getByRole("heading", { level: 1, name: title })).toBeDefined();
    expect(screen.getByRole("note").textContent).toMatch(/approved legal text/);
    expect(screen.getByRole("link", { name: relatedLabel }).getAttribute("href")).toBe(kind === "privacy" ? "/terms" : "/privacy");
    expect(screen.getByText(/not an effective policy or contract/)).toBeDefined();
  });
});
