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

  it("distinguishes account pages from configured authentication and entitlements", () => {
    render(<PricingPage />);

    expect(screen.getByRole("link", { name: /Explore features/ }).getAttribute("href")).toBe("/features");
    expect(screen.getByRole("link", { name: "View contact status" }).getAttribute("href")).toBe("/contact");
    expect(screen.getByText(/contact delivery channel has not been configured/)).toBeDefined();
    expect(screen.getByText(/A sign-in form and registration status page exist, but authentication depends on configured services/)).toBeDefined();
    expect(screen.getByText(/Signing in does not establish a plan or entitlement/)).toBeDefined();
  });
});
