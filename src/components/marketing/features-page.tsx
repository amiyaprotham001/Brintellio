import type { Metadata } from "next";
import Link from "next/link";
import {
  AlignLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Compass,
  FileText,
  Files,
  Headphones,
  Languages,
  LayoutDashboard,
  Microscope,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Explore Brintellio's connected product blueprint for discovery, research, documents, listening, verification, and personal knowledge.",
};

const featureGroups = [
  {
    label: "Find and make sense",
    introduction: "A question can move from first lead to considered understanding.",
    features: [
      {
        name: "Discover",
        description: "Explore authorized feeds and topic sources when the discovery service and its capabilities are enabled.",
        icon: Compass,
      },
      {
        name: "Digest",
        description: "Read source-linked summaries returned by the digest service when it is available to this deployment.",
        icon: AlignLeft,
      },
      {
        name: "Research",
        description: "Develop a question into a source-aware inquiry when the research service is enabled.",
        icon: Microscope,
      },
    ],
  },
  {
    label: "Work with your material",
    introduction: "Bring outside reading and your own working documents into a connected context.",
    features: [
      {
        name: "Documents",
        description: "Work with uploaded documents and page-aware references when document access and processing are enabled.",
        icon: Files,
      },
      {
        name: "Library",
        description: "Manage service-backed saved sources, collections, notes, highlights, and history when available.",
        icon: Bookmark,
      },
      {
        name: "Workspace",
        description: "Organize personal projects and their service-returned resources in your workspace.",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    label: "Return, check, and continue",
    introduction: "Stay close to evidence and revisit useful work in the way that suits you.",
    features: [
      {
        name: "Listen",
        description: "Use authorized audio, resume points, transcripts, and browser-compatible controls when the media service provides them.",
        icon: Headphones,
      },
      {
        name: "Verify",
        description: "Examine service-returned supporting and conflicting evidence, including when the result is inconclusive.",
        icon: ShieldCheck,
      },
      {
        name: "Alerts",
        description: "Configure only the topics, schedules, actions, and history capabilities returned by the monitoring service.",
        icon: Bell,
      },
    ],
  },
  {
    label: "Ask and adapt",
    introduction: "Tools that work across the same source and knowledge trail.",
    features: [
      {
        name: "AI Assistant",
        description: "Ask questions using only your selected context; responses and citations come from the configured assistant service.",
        icon: Sparkles,
      },
      {
        name: "Translate",
        description: "Translate or simplify through supported service languages and styles; output appears only when returned by the service.",
        icon: Languages,
      },
    ],
  },
];

export function FeaturesPage() {
  return (
    <>
      <section data-motion="page" aria-labelledby="features-title" className="border-b border-border/80 bg-card">
        <div className="page-container grid gap-9 py-14 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.55fr)] lg:items-end lg:gap-16 lg:py-24">
          <div className="max-w-3xl">
            <Badge variant="outline" className="mb-6 gap-2 rounded-full border-primary/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              A connected product blueprint
            </Badge>
            <h1 id="features-title" className="font-editorial text-[clamp(2.75rem,7vw,5rem)] leading-[1.04] tracking-[-0.04em]">One line of inquiry. <span className="text-primary">A longer view.</span></h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              Brintellio is being designed to connect discovery, research, and personal knowledge around the sources and questions that matter to you. Not a set of disconnected AI features: one trail you can follow, check, and return to.
            </p>
          </div>
          <Card className="border-primary/15 bg-background p-5 sm:p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-primary">Status, plainly</p>
            <p className="mt-3 font-editorial text-xl leading-snug tracking-tight">Availability depends on configured services.</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Workspace modules use backend capabilities and report when a service is not connected. A feature&apos;s presence here does not imply universal availability or a plan entitlement.</p>
          </Card>
        </div>
      </section>

      <section aria-labelledby="source-trail-title" className="page-container py-14 sm:py-18 lg:py-22">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:items-center lg:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">The connecting idea</p>
            <h2 id="source-trail-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">Keep the source trail in the story.</h2>
            <p className="mt-4 max-w-reading text-sm leading-7 text-muted-foreground">The intended product shape is a shared context across finding, reading, checking, and saving. A generated answer is an interpretation; it should not be confused with its evidence.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              { label: "Find", detail: "Discover" },
              { label: "Understand", detail: "Digest · Research" },
              { label: "Check", detail: "Verify · Translate" },
              { label: "Return", detail: "Listen · Library" },
            ].map(({ label, detail }, index) => (
              <div key={label} className="relative border-t border-border px-1 pb-2 pt-4 sm:min-h-24">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">0{index + 1}</span>
                <p className="mt-2 font-editorial text-lg">{label}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="border-y border-border bg-secondary/35">
        {featureGroups.map(({ label, introduction, features }, groupIndex) => (
          <section key={label} aria-labelledby={`feature-group-${groupIndex}`} className="page-container border-b border-border py-12 last:border-b-0 sm:py-16 lg:py-20">
            <div className="grid gap-6 md:grid-cols-[minmax(13rem,0.65fr)_minmax(0,1.35fr)] md:gap-12">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">Part 0{groupIndex + 1}</p>
                <h2 id={`feature-group-${groupIndex}`} className="mt-3 font-editorial text-2xl leading-tight tracking-tight sm:text-3xl">{label}</h2>
                <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{introduction}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {features.map(({ name, description, icon: Icon }) => (
                  <Card key={name} className="flex h-full flex-col border-border/80 bg-background p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-3">
                      <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon className="size-[18px]" strokeWidth={1.7} /></span>
                      <Badge variant="secondary" className="text-[9px] uppercase tracking-[0.1em]">Service-dependent</Badge>
                    </div>
                    <h3 className="mt-5 font-editorial text-xl tracking-tight">{name}</h3>
                    <p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{description}</p>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        ))}
      </div>

      <section aria-labelledby="features-next-title" className="page-container flex flex-col gap-6 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-18">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Clear boundaries matter</p>
          <h2 id="features-next-title" className="mt-3 font-editorial text-2xl leading-tight tracking-tight sm:text-3xl">Plan access has not been defined.</h2>
          <p className="mt-2 max-w-reading text-sm leading-6 text-muted-foreground">No feature is currently assigned to a paid or free tier. Pricing and availability decisions are pending.</p>
        </div>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row">
          <Button asChild variant="outline"><Link href="/pricing">View pricing status <ArrowRight aria-hidden="true" /></Link></Button>
          <Button asChild><Link href="/login?next=%2Fapp">Sign in to workspace <FileText aria-hidden="true" /></Link></Button>
        </div>
      </section>
    </>
  );
}
