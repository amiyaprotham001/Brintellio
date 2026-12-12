import Link from "next/link";
import { ArrowRight, BookOpenText, CircleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ContactForm } from "./contact-form";

const privacySections = [
  "Notice status and effective date",
  "Who is responsible for the service",
  "Information processed and purposes",
  "Sources, AI providers, and other recipients",
  "Retention, access, correction, and deletion",
  "Cookies, analytics, and device storage",
  "Security practices and incident contact",
  "How to ask questions or exercise a choice",
];

const termsSections = [
  "Operator and service scope",
  "Eligibility and account responsibilities",
  "Availability and changes to the service",
  "Source material, attribution, and rights",
  "AI-assisted outputs and their limitations",
  "Acceptable use",
  "Plans, charges, and cancellation",
  "User material, retention, and deletion",
  "Warranties, liability, and dispute terms",
  "Updates and contact details",
];

export function AboutPage() {
  return (
    <>
      <section data-motion="page" aria-labelledby="about-title" className="border-b border-border/80 bg-card">
        <div className="page-container py-16 sm:py-22 lg:py-28">
          <Badge variant="outline" className="mb-6 rounded-full border-primary/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">About Brintellio</Badge>
          <h1 id="about-title" className="max-w-4xl font-editorial text-[clamp(2.75rem,7vw,5rem)] leading-[1.04] tracking-[-0.04em]">Make space for understanding, not just more information.</h1>
          <p className="mt-7 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            Brintellio is being built as an AI-powered Information, Research & Knowledge Intelligence Platform: a place to follow a question through discovery, reading, research, and the sources behind what you learn.
          </p>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-muted-foreground">The aim is to make information easier to work with while keeping evidence and uncertainty in view. AI-generated interpretation should not be mistaken for an original source or a guarantee of truth.</p>
        </div>
      </section>

      <section aria-labelledby="about-principles-title" className="page-container py-14 sm:py-18 lg:py-22">
        <div className="grid gap-9 md:grid-cols-[minmax(15rem,0.7fr)_minmax(0,1.3fr)] md:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">The product idea</p>
            <h2 id="about-principles-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">Keep inquiry connected to its sources.</h2>
          </div>
          <div className="max-w-2xl space-y-5 text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">
            <p>Instead of treating every answer as a destination, Brintellio is planned around a source-preserving trail: what you found, what you asked, and where an interpretation came from.</p>
            <p>The first product shape is personal research and a saved-resource library. Team collaboration and a universal crawler are not part of the current scope.</p>
            <Button asChild variant="outline"><Link href="/features">Explore the product blueprint <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="about-status-title" className="border-y border-border bg-secondary/35 py-14 sm:py-18 lg:py-22">
        <div className="page-container grid gap-8 md:grid-cols-[4rem_minmax(0,1fr)] md:gap-8 lg:gap-12">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full border border-border bg-background text-warning"><CircleAlert className="size-5" strokeWidth={1.7} /></span>
          <div className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warning">Current stage</p>
            <h2 id="about-status-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">A product in development.</h2>
            <p className="mt-5 text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">Account registration, sign-in, email verification, and recovery use Supabase Auth when deployment configuration is present. Profile updates and personal project management use authenticated APIs; availability of those and other workspaces depends on the services configured for each deployment.</p>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">Some workspace examples are development fixtures. Planned integrations, privacy controls, and team features are not presented as available.</p>
            <Button asChild className="mt-6"><Link href="/login?next=%2Fapp">Sign in to the workspace <ArrowRight aria-hidden="true" /></Link></Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="about-contact-title" className="page-container py-14 sm:py-18">
        <Card className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Stay factual</p><h2 id="about-contact-title" className="mt-3 font-editorial text-2xl tracking-tight">Questions about the current build?</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">A working contact channel has not been connected yet.</p></div>
          <Button asChild variant="outline"><Link href="/contact">Contact page status <ArrowRight aria-hidden="true" /></Link></Button>
        </Card>
      </section>
    </>
  );
}

export function ContactPage() {
  return (
      <section data-motion="page" aria-labelledby="contact-title" className="page-container py-14 sm:py-20 lg:py-24">
      <div className="grid gap-10 lg:grid-cols-[minmax(15rem,0.7fr)_minmax(20rem,1fr)] lg:gap-20">
        <div className="max-w-xl">
          <Badge variant="outline" className="mb-6 rounded-full border-primary/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">Contact</Badge>
          <h1 id="contact-title" className="font-editorial text-[clamp(2.75rem,7vw,4.25rem)] leading-[1.05] tracking-[-0.04em]">A note, prepared locally.</h1>
          <p className="mt-6 text-base leading-7 text-muted-foreground">There is no contact delivery channel in this build. The form below validates fields in your browser only and cannot send a message to Brintellio.</p>
          <Card className="mt-8 border-warning/25 bg-warning/5 p-5">
            <p className="text-sm font-semibold">Required integration</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">A server-side contact endpoint, a configured secure delivery provider, abuse controls, and a reviewed retention policy are required before this form can deliver messages.</p>
          </Card>
          <nav aria-label="Contact page related links" className="mt-7 flex flex-wrap gap-x-5 gap-y-3 text-sm">
            <Link href="/about" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">About Brintellio <ArrowRight aria-hidden="true" className="size-3.5" /></Link>
            <Link href="/privacy" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">Privacy policy status <ArrowRight aria-hidden="true" className="size-3.5" /></Link>
          </nav>
        </div>

        <Card data-motion="content" className="p-5 sm:p-7 lg:p-8">
          <div className="mb-6 flex items-center gap-3 border-b border-border pb-5">
            <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary"><BookOpenText className="size-5" strokeWidth={1.6} /></span>
            <div><h2 className="font-editorial text-xl tracking-tight">Local form preview</h2><p className="mt-1 text-xs text-muted-foreground">Validates in this browser only; not connected to delivery.</p></div>
          </div>
          <ContactForm />
        </Card>
      </div>
    </section>
  );
}

export function LegalStructurePage({ kind }: { kind: "privacy" | "terms" }) {
  const isPrivacy = kind === "privacy";
  const title = isPrivacy ? "Privacy Policy" : "Terms of Service";
  const sections = isPrivacy ? privacySections : termsSections;

  return (
    <article data-motion="page" className="page-container py-12 sm:py-16 lg:py-20">
      <div className="mx-auto max-w-4xl">
        <Badge variant="warning" className="mb-5">Draft structure only</Badge>
        <h1 className="font-editorial text-[clamp(2.5rem,6vw,4.25rem)] leading-tight tracking-[-0.035em]">{title}</h1>
        <p className="mt-5 max-w-reading text-base leading-7 text-muted-foreground">This page is an editorial outline, not an effective policy or contract. Approved legal wording is not available in this project.</p>
        <div role="note" className="mt-6 rounded-md border border-warning/30 bg-warning/5 p-4 text-sm leading-6">
          Do not rely on this outline as legal advice or as a statement of Brintellio&apos;s practices. Product and legal review, plus verified operational details, are required before publication.
        </div>

        <nav aria-label={`${title} sections`} className="mt-10 rounded-lg border border-border bg-card p-5 sm:p-6">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">On this page</h2>
          <ol className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {sections.map((heading, index) => (
              <li key={heading} className="text-sm leading-6">
                <a href={`#section-${index + 1}`} className="text-primary underline-offset-4 hover:underline">{heading}</a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mx-auto mt-12 max-w-reading divide-y divide-border border-y border-border">
          {sections.map((heading, index) => (
            <section key={heading} id={`section-${index + 1}`} aria-labelledby={`legal-heading-${index + 1}`} className="scroll-mt-24 py-7 sm:py-8">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">Section {index + 1}</p>
              <h2 id={`legal-heading-${index + 1}`} className="mt-2 font-editorial text-2xl leading-snug tracking-tight">{heading}</h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">Content pending product facts, jurisdictional review, and approved legal wording.</p>
            </section>
          ))}
        </div>

        <p className="mx-auto mt-7 max-w-reading text-xs leading-6 text-muted-foreground">Status: outline only. No effective date, governing jurisdiction, privacy rights, service obligations, or legal commitments have been stated here.</p>
        <div className="mx-auto mt-8 flex max-w-reading flex-wrap gap-3 border-t border-border pt-6">
          <Button asChild variant="outline"><Link href="/about">About Brintellio</Link></Button>
          <Button asChild><Link href="/contact">View contact status</Link></Button>
        </div>
      </div>
    </article>
  );
}
