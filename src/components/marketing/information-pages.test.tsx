import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { AboutPage, ContactPage, LegalStructurePage } from "./information-pages";

afterEach(cleanup);

describe("public information pages", () => {
  it("describes the product direction and its current implementation stage", () => {
    render(<AboutPage />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Make space for understanding");
    expect(screen.getByRole("heading", { name: "A product in development." })).toBeDefined();
    expect(screen.getByText(/Account registration, sign-in, email verification, and recovery use Supabase Auth when deployment configuration is present/)).toBeDefined();
    expect(screen.getByText(/Profile updates and personal project management use authenticated APIs/)).toBeDefined();
    expect(screen.getByRole("link", { name: /Explore the product blueprint/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: /Sign in to the workspace/ }).getAttribute("href")).toBe("/login?next=%2Fapp");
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

  it.each([
    ["privacy" as const, "Privacy Policy", "Cookies, analytics, and device storage"],
    ["terms" as const, "Terms of Service", "AI-assisted outputs and their limitations"],
  ])("presents the %s page as a navigable draft outline", (kind, title, expectedHeading) => {
    render(<LegalStructurePage kind={kind} />);

    expect(screen.getByRole("heading", { level: 1, name: title })).toBeDefined();
    expect(screen.getByRole("note").textContent).toMatch(/legal advice or as a statement of Brintellio's practices/);
    const sectionLink = screen.getByRole("link", { name: expectedHeading });
    const sectionId = sectionLink.getAttribute("href")?.slice(1);
    expect(sectionId).toBeTruthy();
    expect(document.getElementById(sectionId!)).toBeDefined();
    expect(screen.getAllByText(/Content pending product facts, jurisdictional review, and approved legal wording/).length).toBeGreaterThan(0);
  });
});
