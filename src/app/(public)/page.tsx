import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  Headphones,
  Layers3,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Information, Research & Knowledge Intelligence",
  description:
    "Brintellio is an AI-powered Information, Research & Knowledge Intelligence Platform in development, designed to help people discover, understand, verify, listen to, and remember what matters.",
};

const capabilities = [
  {
    number: "01",
    title: "Follow a question",
    description:
      "Start with a subject you care about and give an inquiry room to develop, instead of losing it among disconnected tabs.",
    icon: Search,
  },
  {
    number: "02",
    title: "Understand the material",
    description:
      "Bring reading and research into a clearer line of thought. AI is intended to assist the work, not stand in for your judgement.",
    icon: Layers3,
  },
  {
    number: "03",
    title: "Keep useful context",
    description:
      "Make it easier to return to what you found, what you were asking, and what you still want to understand.",
    icon: Bookmark,
  },
];

const workflow = [
  {
    name: "Discover",
    description: "Find a useful starting point in a subject, question, or new line of inquiry.",
    icon: Search,
  },
  {
    name: "Understand",
    description: "Put ideas in context and work through material at your own pace.",
    icon: BookOpen,
  },
  {
    name: "Verify",
    description: "Return to original material and check what a claim rests on before relying on it.",
    icon: ShieldCheck,
  },
  {
    name: "Listen",
    description: "Make space for an audio-friendly way back into what you are learning.",
    icon: Headphones,
  },
  {
    name: "Remember",
    description: "Keep the trail of useful ideas close, so the next visit has somewhere to begin.",
    icon: Bookmark,
  },
];

const useCases = [
  {
    index: "A",
    title: "When you are learning something new",
    description:
      "Build a reading path through an unfamiliar field without mistaking a quick summary for the whole subject.",
  },
  {
    index: "B",
    title: "When a story keeps changing",
    description:
      "Stay with a developing topic, keep track of what you have read, and revisit the context behind it.",
  },
  {
    index: "C",
    title: "When research spans many sources",
    description:
      "Give the material for a personal or professional inquiry a more deliberate place to take shape.",
  },
];

function InterfacePreview() {
  return (
    <figure aria-labelledby="preview-caption" className="mx-auto w-full max-w-[36rem]">
      <Card className="overflow-hidden rounded-xl border-border/80 bg-card shadow-popover">
        <div className="flex items-center justify-between gap-3 border-b border-border/80 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary font-editorial text-sm font-semibold text-primary-foreground">B</span>
            <span className="truncate text-xs font-semibold">Brintellio workspace</span>
          </div>
          <Badge variant="outline" className="shrink-0 text-[10px]">Static concept</Badge>
        </div>

        <div className="grid min-h-[20rem] sm:grid-cols-[8.5rem_minmax(0,1fr)]">
          <aside aria-label="Preview navigation" className="hidden border-r border-border/70 bg-secondary/35 p-3 sm:block">
            <p className="px-2 py-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Your space</p>
            <div className="mt-1 flex items-center gap-2 rounded-md bg-primary/10 px-2 py-2 text-[11px] font-medium text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              Overview
            </div>
            <p className="mt-6 px-2 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">A working idea</p>
            <p className="px-2 pt-2 text-[11px] leading-relaxed text-muted-foreground">Questions first. Conclusions later.</p>
          </aside>

          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.13em] text-primary">A place to begin</p>
                <h2 className="mt-2 max-w-sm font-editorial text-xl leading-snug tracking-tight sm:text-2xl">What makes a source worth returning to?</h2>
              </div>
              <Sparkles aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary/70" strokeWidth={1.6} />
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2.5 text-xs text-muted-foreground">
              <Search aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">A question, topic, or source to explore</span>
            </div>

            <div className="mt-4 rounded-md border border-border/80 bg-background p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="secondary" className="text-[10px]">Illustrative research note</Badge>
                <span className="text-[10px] text-muted-foreground">Example layout, not live research</span>
              </div>
              <p className="mt-3 text-xs font-medium leading-relaxed">A useful answer should leave you closer to the material it came from.</p>
              <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3 text-[10px] text-muted-foreground">
                <span aria-hidden="true" className="flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary"><Check className="size-2.5" /></span>
                Trace the idea back to its source
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 text-[10px] leading-relaxed text-muted-foreground">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-warning" />
              Preview only. AI tools and source checks are not live.
            </div>
          </div>
        </div>
      </Card>
      <figcaption id="preview-caption" className="mt-3 px-1 text-xs leading-relaxed text-muted-foreground">
        A static concept assembled with Brintellio&apos;s existing interface components. It does not show active product functionality.
      </figcaption>
    </figure>
  );
}

export default function PublicHomePage() {
  return (
    <>
      <section data-motion="page" aria-labelledby="hero-title" className="relative overflow-hidden border-b border-border/80">
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-40 size-[34rem] rounded-full bg-primary/[0.045] blur-3xl" />
        <div className="page-container relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(28rem,1.08fr)] lg:gap-12 lg:py-24 xl:gap-20 xl:py-28">
          <div className="max-w-2xl">
            <Badge variant="outline" className="mb-6 gap-2 rounded-full border-primary/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
              Information, research & knowledge intelligence
            </Badge>
            <h1 id="hero-title" className="font-editorial text-[clamp(2.75rem,7vw,5.25rem)] leading-[1.03] tracking-[-0.045em]">
              Information is everywhere. <span className="text-primary">Understanding takes work.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              Brintellio is an AI-powered Information, Research & Knowledge Intelligence Platform in development, designed to help you move from discovery to understanding with the source trail still in view.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Button asChild size="lg">
                <Link href="/login?next=%2Fapp">Sign in to your workspace <ArrowRight aria-hidden="true" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/register?next=%2Fapp">Create account</Link>
              </Button>
              <Button asChild size="lg" variant="ghost">
                <Link href="#workflow">See the approach <ArrowDown aria-hidden="true" /></Link>
              </Button>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">The workspace is an early shell. Each authenticated tool depends on its configured backend service and advertised capabilities; this public preview contains static examples only.</p>
          </div>

          <div className="lg:pl-2">
            <InterfacePreview />
          </div>
        </div>
      </section>

      <section aria-labelledby="capabilities-title" id="capabilities" className="page-container scroll-mt-24 py-16 sm:py-22 lg:py-28">
        <div className="grid gap-8 md:grid-cols-[minmax(0,0.75fr)_minmax(20rem,1.25fr)] md:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">A different relationship with information</p>
            <h2 id="capabilities-title" className="mt-4 max-w-xl font-editorial text-heading leading-tight tracking-tight sm:text-title">Not another feed to keep up with.</h2>
          </div>
          <div className="max-w-2xl">
            <p className="text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              Brintellio is being shaped around the work that happens after you find something: asking a better question, making sense of what you read, and remembering where an idea came from.
            </p>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">The capabilities below describe product direction, not tools available in the current workspace.</p>
          </div>
        </div>

        <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
          {capabilities.map(({ number, title, description, icon: Icon }) => (
            <article key={number} className="bg-background p-6 sm:p-8">
              <div className="flex items-center justify-between">
                <span className="font-editorial text-sm text-muted-foreground">{number}</span>
                <Icon aria-hidden="true" className="size-5 text-primary" strokeWidth={1.6} />
              </div>
              <h3 className="mt-8 font-editorial text-xl leading-snug tracking-tight sm:text-2xl">{title}</h3>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="workflow-title" id="workflow" className="scroll-mt-24 border-y border-border bg-card py-16 sm:py-22 lg:py-28">
        <div className="page-container">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">A working method</p>
              <h2 id="workflow-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">Discover to understand, not just to scroll.</h2>
            </div>
            <p className="max-w-md text-sm leading-7 text-muted-foreground">A considered path through information. Each step leaves room to pause, check the material, and decide what deserves your attention.</p>
          </div>

          <ol className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {workflow.map(({ name, description, icon: Icon }, index) => (
              <li key={name} className="relative min-w-0 border-t border-border pt-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-editorial text-sm text-muted-foreground">0{index + 1}</span>
                  <Icon aria-hidden="true" className="size-4 text-primary" strokeWidth={1.7} />
                </div>
                <h3 className="mt-5 font-editorial text-xl tracking-tight">{name}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8 border-l-2 border-primary/40 pl-4 text-sm leading-6 text-muted-foreground">AI can assist with the work; it cannot replace checking important claims against their original material.</p>
        </div>
      </section>

      <section aria-labelledby="highlights-title" className="page-container py-16 sm:py-22 lg:py-28">
        <div className="grid gap-10 lg:grid-cols-[minmax(16rem,0.72fr)_minmax(0,1.28fr)] lg:gap-20">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Designed with intention</p>
            <h2 id="highlights-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">Small shifts that make room for deeper work.</h2>
            <p className="mt-5 text-sm leading-7 text-muted-foreground">The planned experience is less about collecting more and more about making each return more useful.</p>
          </div>

          <div className="divide-y divide-border border-y border-border">
            <article className="grid gap-3 py-6 sm:grid-cols-[3rem_minmax(0,1fr)] sm:gap-5 sm:py-8">
              <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary"><Layers3 className="size-5" strokeWidth={1.6} /></span>
              <div><h3 className="font-editorial text-xl tracking-tight">Follow the thread, not just the headline.</h3><p className="mt-2 max-w-reading text-sm leading-7 text-muted-foreground">Keep a question connected to the material that prompted it, so new information has somewhere to land.</p></div>
            </article>
            <article className="grid gap-3 py-6 sm:grid-cols-[3rem_minmax(0,1fr)] sm:gap-5 sm:py-8">
              <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary"><Headphones className="size-5" strokeWidth={1.6} /></span>
              <div><h3 className="font-editorial text-xl tracking-tight">Make space for more than one way to learn.</h3><p className="mt-2 max-w-reading text-sm leading-7 text-muted-foreground">Move between reading and listening in a way that fits your attention and your day.</p></div>
            </article>
            <article className="grid gap-3 py-6 sm:grid-cols-[3rem_minmax(0,1fr)] sm:gap-5 sm:py-8">
              <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary"><Bookmark className="size-5" strokeWidth={1.6} /></span>
              <div><h3 className="font-editorial text-xl tracking-tight">Pick up where your thinking left off.</h3><p className="mt-2 max-w-reading text-sm leading-7 text-muted-foreground">Return to saved ideas with their context intact, instead of starting the search over.</p></div>
            </article>
          </div>
        </div>
      </section>

      <section aria-labelledby="use-cases-title" className="border-y border-border bg-secondary/45 py-16 sm:py-22 lg:py-28">
        <div className="page-container">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Made for the curious</p>
            <h2 id="use-cases-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">For questions that deserve more than a quick answer.</h2>
          </div>
          <div className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
            {useCases.map(({ index, title, description }) => (
              <article key={index} className="border-t border-border pt-5">
                <span className="font-editorial text-sm text-primary">{index}</span>
                <h3 className="mt-5 max-w-xs font-editorial text-xl leading-snug tracking-tight">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="trust-title" className="page-container py-16 sm:py-22 lg:py-28">
        <div className="grid gap-8 md:grid-cols-[4rem_minmax(0,1fr)] md:gap-8 lg:gap-12">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full border border-border text-primary"><ShieldCheck className="size-5" strokeWidth={1.6} /></span>
          <div className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Privacy & trust</p>
            <h2 id="trust-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">No promises about controls that are not here yet.</h2>
            <p className="mt-5 text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">
              Public pages and their interface preview are static examples and do not accept research material. Account sign-in, registration, email verification, and password recovery use Supabase Auth when deployment configuration is present. Authenticated workspace tools depend on their connected services and reported capabilities; this page does not imply that every tool is enabled.
            </p>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">Please do not treat the illustrative preview as a secure place to store sensitive information.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="closing-title" className="border-t border-border bg-primary text-primary-foreground">
        <div className="page-container flex flex-col gap-7 py-14 sm:py-18 md:flex-row md:items-end md:justify-between lg:py-22">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary-foreground">A more thoughtful way forward</p>
            <h2 id="closing-title" className="mt-4 font-editorial text-heading leading-tight tracking-tight sm:text-title">Good questions are worth staying with.</h2>
            <p className="mt-4 max-w-reading text-sm leading-7 text-primary-foreground/80">Take a look at the workspace as it exists today. The product is still taking shape.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" variant="secondary"><Link href="/login?next=%2Fapp">Sign in to the workspace <ArrowRight aria-hidden="true" /></Link></Button>
            <Button asChild size="lg" variant="outline" className="border-primary-foreground/35 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"><Link href="/register?next=%2Fapp">Create account</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}
