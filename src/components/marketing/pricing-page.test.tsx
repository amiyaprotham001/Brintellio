import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PricingPage } from "./pricing-page";

afterEach(cleanup);

describe("pricing page", () => {
  it("marks all plan, feature, quota, price, and billing configuration as pending", () => {
    render(<PricingPage />);

    expect(screen.getByRole("heading", { name: "Pricing is not yet available." })).toBeDefined();
    expect(screen.getByText(/Billing, entitlements and usage limits have not been published/)).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("routes account actions to configured auth pages without inventing a plan", () => {
    render(<PricingPage />);

    expect(screen.getByRole("link", { name: /Explore features/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: "View contact status" }).getAttribute("href")).toBe("/contact");
    expect(screen.getByText(/contact delivery channel has not been configured/)).toBeDefined();
  });
});
