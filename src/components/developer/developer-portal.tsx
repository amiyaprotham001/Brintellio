import Link from "next/link";
import { ArrowRight, BookOpen, ChartNoAxesColumnIncreasing, KeyRound, LockKeyhole, Webhook } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { DeveloperNavigation } from "./developer-navigation";

function PortalFrame({ children }: { children: React.ReactNode }) {
  return <div className="page-container py-8 sm:py-10 lg:py-12"><DeveloperNavigation />{children}</div>;
}

function PlannedNotice({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-4 text-sm leading-relaxed text-muted-foreground">{children}</div>;
}

const portalSections = [
  { title: "API documentation", href: "/app/developer/docs", description: "Read the public API readiness and authentication guidance.", label: "Foundation available", icon: BookOpen },
  { title: "API key management", href: "/app/developer/api-keys", description: "Key creation, rotation, and revocation require a secure backend lifecycle.", label: "Planned", icon: KeyRound },
  { title: "Usage dashboard", href: "/app/developer/usage", description: "Usage metrics require an authoritative developer usage ledger.", label: "Planned", icon: ChartNoAxesColumnIncreasing },
  { title: "Webhooks", href: "/app/developer/webhooks", description: "Endpoint management and delivery history require a signed event service.", label: "Planned", icon: Webhook },
];

export function DeveloperOverview() {
  return <PortalFrame><PageHeader eyebrow="Developer tools" title="Developer portal" description="A documentation-first foundation for future Brintellio integrations. Public API operations are not enabled yet." />
    <section aria-label="Developer API status" className="mt-7 rounded-lg border border-border bg-card p-5 sm:p-7"><div className="flex items-start gap-3"><LockKeyhole aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" /><div><h2 className="font-editorial text-xl">Public API not available</h2><p className="mt-2 max-w-reading text-sm leading-relaxed text-muted-foreground">No public API base URL, credentials, usage service, or webhook delivery service is configured. Internal authenticated product routes are not a public integration surface.</p></div></div></section>
    <section aria-labelledby="developer-sections-title" className="mt-9"><div className="mb-4"><h2 id="developer-sections-title" className="font-editorial text-2xl tracking-tight">Portal sections</h2><p className="mt-1 text-sm text-muted-foreground">Documentation navigation is available; operational tools stay disabled until backed by services.</p></div><ul className="grid gap-3 md:grid-cols-2">{portalSections.map(({ title, href, description, label, icon: Icon }) => <li key={href}><Link href={href} className="group flex h-full min-h-36 flex-col rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 sm:p-5"><div className="flex items-center justify-between gap-3"><Icon aria-hidden="true" className="size-5 text-primary" /><span className="rounded-full border border-border px-2 py-1 text-[11px] text-muted-foreground">{label}</span></div><h3 className="mt-4 flex items-center gap-2 font-medium">{title}<ArrowRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" /></h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p></Link></li>)}</ul></section>
  </PortalFrame>;
}

const docsNavigation = [
  { id: "getting-started", label: "Getting started" },
  { id: "authentication", label: "Authentication" },
  { id: "api-reference", label: "API reference" },
  { id: "errors-and-limits", label: "Errors and limits" },
];

export function DeveloperDocs() {
  return <PortalFrame><PageHeader eyebrow="Developer tools · Documentation" title="API documentation" description="A navigable documentation foundation with clear availability boundaries. No public endpoints are published yet." />
    <div className="mt-7 grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Documentation sections" className="rounded-lg border border-border bg-card p-3 lg:sticky lg:top-6"><ul className="space-y-1">{docsNavigation.map(({ id, label }) => <li key={id}><a className="flex min-h-[var(--control-height-lg)] items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href={`#${id}`}>{label}</a></li>)}</ul></nav>
      <article className="min-w-0 space-y-5">
        <section id="getting-started" className="scroll-mt-6 rounded-lg border border-border bg-card p-5 sm:p-6"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Status: planned</p><h2 className="mt-2 font-editorial text-2xl">Getting started</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Brintellio has not published a public API base URL, access policy, or integration guide. There is no setup command or example request to run yet. This page will be updated when a supported public API is released.</p></section>
        <section id="authentication" className="scroll-mt-6 rounded-lg border border-border bg-card p-5 sm:p-6"><h2 className="font-editorial text-2xl">Authentication</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Public developer credentials are not available. Do not create or embed credentials, reuse a browser session token, or send requests to Brintellio&apos;s internal `/api/v1/*` product routes as an external integration.</p></section>
        <section id="api-reference" className="scroll-mt-6 rounded-lg border border-border bg-card p-5 sm:p-6"><h2 className="font-editorial text-2xl">API reference</h2><PlannedNotice><span className="font-medium text-foreground">No public endpoint reference has been published.</span> Internal product API contracts describe first-party app behavior and are not a supported public API.</PlannedNotice></section>
        <section id="errors-and-limits" className="scroll-mt-6 rounded-lg border border-border bg-card p-5 sm:p-6"><h2 className="font-editorial text-2xl">Errors and limits</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Public error formats, rate limits, quotas, version guarantees, and support policies have not been announced. Treat all developer operations as unavailable until those contracts are published.</p></section>
      </article>
    </div>
  </PortalFrame>;
}

const plannedContent = {
  "api-keys": { title: "API key management", eyebrow: "Credentials", description: "Create, rotate, and revoke developer credentials through a secure lifecycle.", icon: KeyRound, detail: "Key management is planned. No key listing or issuance service is connected, so create, reveal, rotate, and revoke actions are unavailable." },
  usage: { title: "Usage dashboard", eyebrow: "Usage", description: "Review authoritative API requests and feature usage for a developer account.", icon: ChartNoAxesColumnIncreasing, detail: "Usage reporting is planned. No usage ledger is connected, so metrics and quotas are not displayed as zero or estimated values." },
  webhooks: { title: "Webhooks", eyebrow: "Events", description: "Configure signed event delivery and inspect real delivery attempts.", icon: Webhook, detail: "Webhook management is planned. No endpoints, event subscriptions, signing secrets, or delivery events are available." },
} as const;

export type DeveloperPlannedSection = keyof typeof plannedContent;

export function DeveloperPlannedPage({ section }: { section: DeveloperPlannedSection }) {
  const content = plannedContent[section];
  const Icon = content.icon;
  return <PortalFrame><PageHeader eyebrow={`Developer portal · ${content.eyebrow}`} title={content.title} description={content.description} />
    <section aria-label={`${content.title} availability`} className="mt-7 rounded-lg border border-border bg-card p-5 sm:p-7"><div className="flex items-start gap-3"><Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" /><div><span className="rounded-full border border-border px-2 py-1 text-xs text-muted-foreground">Planned · unavailable</span><p className="mt-4 max-w-reading text-sm leading-relaxed text-muted-foreground">{content.detail}</p></div></div></section>
    <div className="mt-5"><Link href="/app/developer/docs" className="text-sm font-medium text-primary underline underline-offset-4">Read API documentation status</Link></div>
  </PortalFrame>;
}
