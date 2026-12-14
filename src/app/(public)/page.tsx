import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bookmark } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export const metadata: Metadata = {
  title: "Information, Research & Knowledge Intelligence",
  description: "Brintellio is an information, research and knowledge intelligence platform in development, designed to connect discovery, evidence and personal knowledge.",
  openGraph: {
    title: "Brintellio | Information, Research & Knowledge Intelligence",
    description: "An information, research and knowledge intelligence platform in development, connecting discovery, evidence and personal knowledge.",
    type: "website",
  },
};

const journey = [
  ["Discover", "Find a starting point for a question or subject."],
  ["Understand", "Read and research with the original material in view."],
  ["Verify", "Examine what a claim rests on and what remains uncertain."],
  ["Listen", "Return to information in an audio format when available."],
  ["Remember", "Keep useful knowledge connected to its context."],
] as const;

const capabilities = [
  { number: "01", title: "Discover and understand", text: "A place for reading, research and the sources behind a question." },
  { number: "02", title: "Work with evidence", text: "An intended path from a claim or document back to its supporting material." },
  { number: "03", title: "Keep knowledge close", text: "A home for returning to useful material, notes and listening when services are available." },
] as const;

function WorkspacePreview() {
  return (
    <figure className="w-full max-w-[39rem]" aria-labelledby="preview-caption">
      <Card className="overflow-hidden bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <span className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className="flex size-7 items-center justify-center rounded-sm bg-primary font-editorial text-primary-foreground">B</span> Brintellio</span>
          <Badge variant="outline">Static preview</Badge>
        </div>
        <div className="min-w-0 p-5 sm:p-6">
          <p className="type-metadata font-medium text-muted-foreground">Workspace / Library</p>
          <p className="mt-2 font-editorial text-2xl leading-tight">Saved resources</p>
          <p className="mt-2 max-w-reading text-sm leading-6 text-muted-foreground">A place to return to material and its context.</p>
          <EmptyState variant="compact" icon={Bookmark} className="mt-6" title="Your library" description="Saved material appears here when the library service is available." />
        </div>
      </Card>
      <figcaption id="preview-caption" className="mt-3 text-xs leading-5 text-muted-foreground">A static preview using the workspace&apos;s shared empty-state component. It is not live workspace data.</figcaption>
    </figure>
  );
}

export default function PublicHomePage() {
  return (
    <>
      <section aria-labelledby="hero-title" className="border-b border-border">
        <div className="page-container grid items-center gap-10 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:py-20">
          <div className="max-w-2xl">
            <p className="type-metadata font-semibold uppercase tracking-[0.14em] text-primary">Information · Research · Knowledge</p>
            <h1 id="hero-title" className="type-display mt-5">A clearer path from information to understanding.</h1>
            <p className="type-reading mt-5 max-w-reading text-muted-foreground">Brintellio is an AI-powered information, research and knowledge intelligence platform in development, designed to keep questions, evidence and useful knowledge connected.</p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Button asChild size="lg"><Link href="/features">Explore the platform <ArrowRight aria-hidden="true" /></Link></Button>
              <Link href="/login?next=%2Fapp" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline decoration-border underline-offset-4 hover:decoration-primary">Sign in</Link>
            </div>
            <p className="mt-5 max-w-lg text-xs leading-5 text-muted-foreground">The workspace is in development. Feature availability depends on connected services; the preview does not show live results.</p>
          </div>
          <WorkspacePreview />
        </div>
      </section>

      <section id="journey" aria-labelledby="journey-title" className="page-container py-14 md:py-16">
        <div className="grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-12">
          <div><p className="type-metadata font-semibold uppercase tracking-[0.14em] text-primary">The connected journey</p><h2 id="journey-title" className="type-heading mt-3">Follow the question, not just the answer.</h2></div>
          <p className="type-body max-w-reading text-muted-foreground">Brintellio is being designed around the continuity from original source to evidence, understanding and personal knowledge. These steps are a product direction, not a claim that every service is active.</p>
        </div>
        <ol className="mt-8 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-5">
          {journey.map(([title, description], index) => <li key={title} className="border-t border-border py-4"><span className="type-metadata text-muted-foreground">0{index + 1}</span><h3 className="type-subheading mt-2 font-editorial">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p></li>)}
        </ol>
      </section>

      <section aria-labelledby="capabilities-title" className="border-y border-border bg-card">
        <div className="page-container grid gap-8 py-14 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] md:gap-14 md:py-16">
          <div><p className="type-metadata font-semibold uppercase tracking-[0.14em] text-primary">The platform</p><h2 id="capabilities-title" className="type-heading mt-3">Built around the work between finding and knowing.</h2><p className="mt-4 text-sm leading-6 text-muted-foreground">A small set of connected capabilities, with availability made clear.</p><Link href="/features" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline decoration-border underline-offset-4 hover:decoration-primary">Explore capabilities <ArrowRight aria-hidden="true" className="size-4" /></Link></div>
          <div className="editorial-list">{capabilities.map(({ number, title, text }) => <article key={number} className="grid gap-2 py-5 sm:grid-cols-[3rem_minmax(0,1fr)] sm:gap-4"><span className="type-metadata text-muted-foreground">{number}</span><div><h3 className="type-subheading font-editorial">{title}</h3><p className="mt-2 max-w-reading text-sm leading-6 text-muted-foreground">{text}</p></div></article>)}</div>
        </div>
      </section>

      <section aria-labelledby="evidence-title" className="page-container grid gap-6 py-14 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] md:gap-14 md:py-16">
        <div><p className="type-metadata font-semibold uppercase tracking-[0.14em] text-primary">A source-aware approach</p><h2 id="evidence-title" className="type-heading mt-3">The source belongs in the story.</h2></div>
        <div className="max-w-reading space-y-4 text-sm leading-7 text-muted-foreground"><p>AI can help make information easier to work with, but an interpretation is not the same as its source. Important claims deserve a return to the original material and an honest view of uncertainty.</p><p>Brintellio is in development. Account access and individual tools depend on their configured services; no accuracy or availability guarantee is implied.</p></div>
      </section>

      <section aria-labelledby="next-title" className="border-t border-border bg-primary text-primary-foreground"><div className="page-container flex flex-col gap-6 py-12 md:flex-row md:items-end md:justify-between"><div><p className="type-metadata font-semibold uppercase tracking-[0.14em] text-primary-foreground">Continue exploring</p><h2 id="next-title" className="type-heading mt-3">Good questions deserve context.</h2><p className="mt-3 max-w-reading text-sm leading-6 text-primary-foreground/90">See the product direction and what is still being built.</p></div><Button asChild variant="secondary" size="lg"><Link href="/features">Explore features <ArrowRight aria-hidden="true" /></Link></Button></div></section>
    </>
  );
}
