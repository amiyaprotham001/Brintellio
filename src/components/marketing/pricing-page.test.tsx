import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PricingPage } from "./pricing-page";

afterEach(cleanup);

describe("pricing page", () => {
  it("marks all plan, feature, quota, price, and billing configuration as pending", () => {
    render(<PricingPage />);

    expect(screen.getByRole("table", { name: "Brintellio plan configuration status" })).toBeDefined();
    for (const status of ["No plans published", "Feature entitlements", "Usage limits", "Price and billing frequency"]) {
      expect(screen.getAllByText(new RegExp(status, "i")).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText("Not configured")).toHaveLength(4);
    expect(screen.getByText(/No price, currency, or billing frequency is published/)).toBeDefined();
    expect(screen.getByText(/Registration and sign-in use Supabase Auth when deployment configuration is present/)).toBeDefined();
  });

  it("routes account actions to configured auth pages without inventing a plan", () => {
    render(<PricingPage />);

    expect(screen.getByRole("link", { name: /Explore features/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login?next=%2Fapp");
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe("/register?next=%2Fapp");
  });
});
