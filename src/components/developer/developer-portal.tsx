import Link from "next/link";
import { ArrowRight, BookOpen, ChartNoAxesColumnIncreasing, Code2, KeyRound, LockKeyhole, Webhook } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { DeveloperNavigation } from "./developer-navigation";

function PortalFrame({ children }: { children: React.ReactNode }) {
  return <div className="page-container py-8 sm:py-10 lg:py-12"><DeveloperNavigation />{children}</div>;
}

const portalSections = [
  { title: "API documentation", href: "/app/developer/docs", description: "Read the public API status and documentation boundaries.", label: "Status guide", icon: BookOpen },
  { title: "API key management", href: "/app/developer/api-keys", description: "Credentials and their lifecycle are not available.", label: "Planned", icon: KeyRound },
  { title: "Usage dashboard", href: "/app/developer/usage", description: "Developer usage reporting is not available.", label: "Planned", icon: ChartNoAxesColumnIncreasing },
  { title: "Webhooks", href: "/app/developer/webhooks", description: "Event subscriptions and delivery are not available.", label: "Planned", icon: Webhook },
  { title: "SDKs", href: "/app/developer/docs#sdks", description: "No public SDKs or installation instructions are published.", label: "Not published", icon: Code2 },
];

export function DeveloperOverview() {
  return <PortalFrame><PageHeader eyebrow="Developer tools" title="Developer portal" description="A documentation-first foundation for future Brintellio integrations. Public API operations are not enabled yet." />
    <section aria-label="Developer API status" className="mt-7 border-l-2 border-border bg-muted/30 px-5 py-5 sm:px-6"><div className="flex items-start gap-3"><LockKeyhole aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" /><div><p className="text-xs font-medium text-muted-foreground">Platform status · Planned</p><h2 className="mt-1 font-editorial text-xl">Public API not available</h2><p className="mt-2 max-w-reading text-sm leading-relaxed text-muted-foreground">No public API base URL, credentials, usage service, or webhook delivery service is configured. Internal authenticated product routes are not a public integration surface.</p></div></div></section>
    <section aria-labelledby="developer-sections-title" className="mt-9 max-w-4xl"><div className="mb-4"><h2 id="developer-sections-title" className="font-editorial text-2xl tracking-tight">Explore the portal</h2><p className="mt-1 text-sm text-muted-foreground">These pages explain availability; they do not enable integrations.</p></div><ul className="divide-y divide-border border-y border-border">{portalSections.map(({ title, href, description, label, icon: Icon }) => <li key={href}><Link href={href} className="group flex min-h-[var(--control-height-lg)] items-start gap-3 py-4 hover:bg-muted/30"><Icon aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="font-medium group-hover:text-primary">{title}</span><span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{description}</span></span><span className="shrink-0 text-xs text-muted-foreground">{label}</span><ArrowRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /></Link></li>)}</ul></section>
  </PortalFrame>;
}

const docsNavigation = [
  { id: "getting-started", label: "Getting started" },
  { id: "authentication", label: "Authentication" },
  { id: "api-reference", label: "API reference" },
  { id: "errors-and-limits", label: "Errors and limits" },
  { id: "sdks", label: "SDKs" },
];

export function DeveloperDocs() {
  return <PortalFrame><PageHeader eyebrow="Developer tools · Documentation" title="API documentation" description="A navigable documentation foundation with clear availability boundaries. No public endpoints are published yet." />
    <div className="mt-7 grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Documentation sections" className="border-y border-border py-2 lg:sticky lg:top-6"><p className="px-3 py-2 text-xs font-medium text-muted-foreground">On this page</p><ul>{docsNavigation.map(({ id, label }) => <li key={id}><a className="flex min-h-[var(--control-height-lg)] items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground" href={`#${id}`}>{label}</a></li>)}</ul></nav>
      <article className="min-w-0 max-w-reading divide-y divide-border">
        <section id="getting-started" className="scroll-mt-6 pb-6"><p className="text-xs font-medium text-muted-foreground">Status · Planned</p><h2 className="mt-2 font-editorial text-2xl">Getting started</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Brintellio has not published a public API base URL, access policy, or integration guide. There is no setup command or example request to run.</p></section>
        <section id="authentication" className="scroll-mt-6 py-6"><h2 className="font-editorial text-2xl">Authentication</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Public developer credentials are not available. Do not reuse a browser session token or use internal product routes as an external integration.</p></section>
        <section id="api-reference" className="scroll-mt-6 py-6"><h2 className="font-editorial text-2xl">API reference</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">No public endpoint reference has been published.</span> Internal product API contracts describe first-party app behavior and are not a supported public API.</p></section>
        <section id="errors-and-limits" className="scroll-mt-6 py-6"><h2 className="font-editorial text-2xl">Errors and limits</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">Public error formats, rate limits, quotas, version guarantees, and support policies have not been announced. Treat all developer operations as unavailable until those contracts are published.</p></section>
        <section id="sdks" className="scroll-mt-6 py-6"><h2 className="font-editorial text-2xl">SDKs</h2><p className="mt-3 text-sm leading-relaxed text-muted-foreground">No public Brintellio SDKs or installation instructions have been published. SDK availability has not been announced.</p></section>
      </article>
    </div>
  </PortalFrame>;
}

const plannedContent = {
  "api-keys": { title: "API key management", eyebrow: "Credentials", description: "Availability of developer credentials and key management.", icon: KeyRound, detail: "Key management is planned. No key listing or issuance service is connected, so create, reveal, rotate, and revoke actions are unavailable." },
  usage: { title: "Usage dashboard", eyebrow: "Usage", description: "Availability of developer usage reporting.", icon: ChartNoAxesColumnIncreasing, detail: "Usage reporting is planned. No usage ledger is connected, so metrics and quotas are not displayed as zero or estimated values." },
  webhooks: { title: "Webhooks", eyebrow: "Events", description: "Availability of event subscriptions and delivery.", icon: Webhook, detail: "Webhook management is planned. No endpoints, event subscriptions, signing secrets, or delivery events are available." },
} as const;

export type DeveloperPlannedSection = keyof typeof plannedContent;

export function DeveloperPlannedPage({ section }: { section: DeveloperPlannedSection }) {
  const content = plannedContent[section];
  const Icon = content.icon;
  return <PortalFrame><PageHeader eyebrow={`Developer portal · ${content.eyebrow}`} title={content.title} description={content.description} />
    <section aria-label={`${content.title} availability`} className="mt-7 max-w-reading border-l-2 border-border bg-muted/30 px-5 py-5 sm:px-6"><div className="flex items-start gap-3"><Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" /><div><h2 className="font-medium">Planned · unavailable</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{content.detail}</p></div></div></section>
    <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3"><Link href="/app/developer" className="text-sm font-medium text-primary underline underline-offset-4">Developer overview</Link><Link href="/app/developer/docs" className="text-sm font-medium text-primary underline underline-offset-4">Read API documentation status</Link></div>
  </PortalFrame>;
}
