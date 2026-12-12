import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CircleHelp, Compass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Brintellio has no published plans, prices, billing frequency, usage limits, or feature entitlements yet.",
};

const pendingDetails = [
  {
    label: "Plan names",
    status: "Not configured",
    detail: "No free, paid, or team plans are defined.",
  },
  {
    label: "Feature access",
    status: "Not configured",
    detail: "No feature has been assigned to a plan entitlement.",
  },
  {
    label: "Usage limits",
    status: "Not configured",
    detail: "No user-facing quota is configured or advertised.",
  },
  {
    label: "Price and billing",
    status: "Not configured",
    detail: "No price, currency, or billing frequency is published.",
  },
];

export function PricingPage() {
  return (
    <>
      <section data-motion="page" aria-labelledby="pricing-title" className="border-b border-border/80 bg-card">
        <div className="page-container py-14 sm:py-20 lg:py-24">
          <Badge variant="outline" className="mb-6 gap-2 rounded-full border-warning/35 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-warning">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-warning" />
            Pricing configuration pending
          </Badge>
          <div className="grid gap-9 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.5fr)] lg:items-end lg:gap-16">
            <div className="max-w-3xl">
              <h1 id="pricing-title" className="font-editorial text-[clamp(2.75rem,7vw,5rem)] leading-[1.04] tracking-[-0.04em]">A clear price starts with a real plan.</h1>
              <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
                Brintellio has not published plans yet. We will not put made-up numbers in a pricing table or imply that future features have already been allocated to tiers.
              </p>
            </div>
            <Card className="border-warning/20 bg-background p-5 sm:p-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-warning">What this means today</p>
              <p className="mt-3 font-editorial text-xl leading-snug tracking-tight">No checkout. No billing cycle. No quotas.</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">No checkout, payment processor, or billing action is configured.</p>
            </Card>
          </div>
        </div>
      </section>

      <section aria-labelledby="comparison-title" className="page-container py-14 sm:py-18 lg:py-22">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Plan comparison</p>
          <h2 id="comparison-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">The comparison, without fictional tiers.</h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">There are no configured plan rows to compare. These are the decisions that need to exist before a meaningful comparison can be published.</p>
        </div>

        <div className="mt-8 overflow-hidden rounded-xl border border-border bg-card shadow-soft">
          <div role="table" aria-label="Brintellio plan configuration status">
            <div role="row" className="hidden grid-cols-[1fr_1.2fr_1fr_1.3fr] gap-4 border-b border-border bg-secondary/50 px-5 py-3 sm:grid sm:px-6">
              {["Plan", "Feature entitlements", "Usage limits", "Price and billing frequency"].map((label) => (
                <div role="columnheader" key={label} className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
              ))}
            </div>
            <div role="row" className="grid grid-cols-1 divide-y divide-border sm:grid-cols-[1fr_1.2fr_1fr_1.3fr] sm:divide-y-0 sm:gap-4 sm:px-6">
              <div role="cell" className="px-5 py-4 sm:px-0 sm:py-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Plan</p>
                <p className="mt-1 text-sm font-medium">No plans published</p>
              </div>
              <div role="cell" className="px-5 py-4 sm:px-0 sm:py-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Feature entitlements</p>
                <p className="mt-1 text-sm text-muted-foreground">Pending configuration</p>
              </div>
              <div role="cell" className="px-5 py-4 sm:px-0 sm:py-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Usage limits</p>
                <p className="mt-1 text-sm text-muted-foreground">Pending configuration</p>
              </div>
              <div role="cell" className="px-5 py-4 sm:px-0 sm:py-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground sm:hidden">Price and billing frequency</p>
                <p className="mt-1 text-sm text-muted-foreground">Pending configuration</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {pendingDetails.map(({ label, status, detail }) => (
            <Card key={label} className="p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{label}</h3>
                <CircleHelp aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.7} />
              </div>
              <p className="mt-3 text-xs font-medium text-warning">{status}</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="access-title" className="border-y border-border bg-secondary/35 py-14 sm:py-18 lg:py-22">
        <div className="page-container grid gap-8 md:grid-cols-[minmax(0,0.8fr)_minmax(18rem,1.2fr)] md:items-start md:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Current access</p>
            <h2 id="access-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">A workspace shell, not a subscription offer.</h2>
          </div>
          <div className="max-w-2xl">
            <p className="text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">The <code className="rounded bg-background px-1.5 py-0.5 text-[0.9em] text-foreground">/app</code> route opens an authenticated interface shell. Registration and sign-in use Supabase Auth when deployment configuration is present; a successful account does not imply a plan entitlement.</p>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">No plan, checkout, or sales contact destination is configured. No price, quota, subscription, or billing value is implied here.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="pricing-actions-title" className="page-container py-14 sm:py-18">
          <div className="flex flex-col gap-7 rounded-xl border border-border bg-card p-6 sm:p-8 xl:flex-row xl:items-center xl:justify-between lg:p-10">
          <div className="max-w-xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">No action hidden behind a price</p>
            <h2 id="pricing-actions-title" className="mt-3 font-editorial text-2xl leading-tight tracking-tight sm:text-3xl">Explore the product direction.</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Account access is available through the existing Supabase Auth pages. Paid plans and sales contact are not configured.</p>
          </div>
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:flex-wrap">
            <Button asChild variant="outline"><Link href="/features">Explore features <Compass aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline"><Link href="/login?next=%2Fapp">Sign in</Link></Button>
            <Button asChild><Link href="/register?next=%2Fapp">Create account</Link></Button>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">Auth pages will report if this deployment&apos;s Supabase configuration is unavailable. <Link href="/" className="font-medium text-primary underline-offset-4 hover:underline">Return to Brintellio home <ArrowRight aria-hidden="true" className="inline size-3" /></Link></p>
      </section>
    </>
  );
}
