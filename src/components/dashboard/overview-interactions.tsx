"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  AudioLines,
  Bell,
  BookOpen,
  Bookmark,
  FileText,
  Microscope,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useAudioPlayerActions, type AudioItem } from "@/components/audio";
import { Button } from "@/components/ui/button";
import { GlobalSearchShortcutButton } from "@/components/shell/global-search";
import { PageHeader } from "@/components/shell/page-header";
import { useShellAccountProfile } from "@/components/shell/application-shell";
import { formatDiscoverDate, isRecord, parseDiscoverStory, validDate, type DiscoverStory } from "@/lib/discover/contracts";
import { StoryDates, StorySourceLink } from "@/components/discover/story-provenance";
import { parseAlertWorkspace, type AlertItem } from "@/lib/alerts/contracts";
import { parseAudioLibrary, type AudioAsset } from "@/lib/audio/contracts";
import { parseDocumentList, type DocumentItem } from "@/lib/documents/contracts";
import { parsePersonalLibrary, type LibrarySavedItem } from "@/lib/library/contracts";
import type { DashboardFixtures } from "@/lib/dashboard/fixtures";

type LoadState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

type ResearchItem = { id: string; question: string; status: string; createdAt: string };
type DashboardData = {
  feed: DiscoverStory[];
  research: ResearchItem[];
  documents: DocumentItem[];
  listening: AudioAsset[];
  saved: LibrarySavedItem[];
  alerts: AlertItem[];
};
type DashboardStates = { [K in keyof DashboardData]: LoadState<DashboardData[K]> };

const loadingStates: DashboardStates = {
  feed: { status: "loading" },
  research: { status: "loading" },
  documents: { status: "loading" },
  listening: { status: "loading" },
  saved: { status: "loading" },
  alerts: { status: "loading" },
};

function parseFeed(value: unknown): DiscoverStory[] | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || !(value.page.nextCursor === null || typeof value.page.nextCursor === "string")) return null;
  const items = value.data.map(parseDiscoverStory);
  return items.some((item) => item === null) ? null : items as DiscoverStory[];
}

function parseResearch(value: unknown): ResearchItem[] | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || !(value.page.nextCursor === null || typeof value.page.nextCursor === "string")) return null;
  const items: ResearchItem[] = [];
  for (const item of value.data) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || typeof item.question !== "string" || typeof item.status !== "string") return null;
    const createdAt = validDate(item.createdAt);
    if (!createdAt) return null;
    items.push({ id: item.id, question: item.question, status: item.status, createdAt });
  }
  return items;
}

function parseListening(value: unknown): AudioAsset[] | null {
  const library = parseAudioLibrary(value);
  return library ? library.continueListening : null;
}

function fetchError(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again to load private workspace data.";
  if (status === 403) return "This data is not available to your account.";
  if (status === 404) return "This service is not connected yet. No example data is shown here.";
  if (status === 429) return "The service is busy. Try refreshing in a moment.";
  return status ? "The service could not load this section. Try refreshing." : "The service could not be reached. No example data is shown here.";
}

async function requestData<T>(url: string, signal: AbortSignal, parse: (value: unknown) => T | null): Promise<T> {
  const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" }, signal });
  if (!response.ok) throw new Error(String(response.status));
  const parsed = parse(await response.json());
  if (parsed === null) throw new Error("response");
  return parsed;
}

function resourceHref(item: LibrarySavedItem) {
  const id = encodeURIComponent(item.resourceId);
  if (item.resourceType === "article") return `/app/articles/${id}`;
  if (item.resourceType === "document") return `/app/documents/${id}`;
  if (item.resourceType === "topic") return `/app/topics/${id}`;
  return `/app/research?taskId=${id}`;
}

function resumeItem(asset: AudioAsset): AudioItem {
  return {
    id: asset.id,
    url: asset.url,
    title: asset.title,
    subtitle: `${asset.resource.type} · ${asset.resource.title}`,
    resourceType: asset.resource.type,
    resourceId: asset.resource.id,
    durationSeconds: asset.durationSeconds,
    resumePositionSeconds: asset.positionSeconds,
    transcript: asset.transcript,
    playbackRates: asset.playbackRates,
    queueSupported: asset.queueSupported,
  };
}

function ResumeAudioButton({ asset }: { asset: AudioAsset }) {
  const { load, play } = useAudioPlayerActions();
  return <Button type="button" size="sm" variant="outline" onClick={() => { load(resumeItem(asset)); void play(); }}>Resume</Button>;
}

function DashboardSection<T>({
  id,
  title,
  icon: Icon,
  state,
  endpoint,
  action,
  emptyMessage,
  children,
}: {
  id: string;
  title: string;
  icon: typeof Bell;
  state: LoadState<T[]>;
  endpoint?: string;
  action?: { href: string; label: string };
  emptyMessage: string;
  children?: (data: T[]) => ReactNode;
}) {
  return <section aria-labelledby={id} className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
      <div className="flex min-w-0 items-center gap-2.5"><Icon aria-hidden="true" className="size-4 shrink-0 text-primary" strokeWidth={1.8} /><h2 id={id} className="truncate font-editorial text-lg leading-tight tracking-tight">{title}</h2></div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{endpoint && <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">Live data</span>}{action && <Link href={action.href} className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary underline decoration-primary/30 underline-offset-2">{action.label}<ArrowRight aria-hidden="true" className="size-3.5" /></Link>}</div>
    </header>
    {state.status === "loading" && <div role="status" className="space-y-3 py-2" aria-label={`Loading ${title.toLowerCase()}`}><span className="block h-3 w-4/5 animate-pulse rounded bg-muted motion-reduce:animate-none" /><span className="block h-3 w-3/5 animate-pulse rounded bg-muted motion-reduce:animate-none" /><span className="block h-3 w-2/5 animate-pulse rounded bg-muted motion-reduce:animate-none" /></div>}
    {state.status === "error" && <div role="alert" className="py-2"><p className="text-sm leading-relaxed text-muted-foreground">{state.message}</p>{endpoint && <p className="mt-2 text-[11px] text-muted-foreground">Source: {endpoint}</p>}</div>}
    {state.status === "ready" && state.data.length === 0 && <p className="py-2 text-sm leading-relaxed text-muted-foreground">{emptyMessage}</p>}
    {state.status === "ready" && state.data.length > 0 && children?.(state.data)}
  </section>;
}

function UnsupportedSection({
  title,
  icon: Icon,
  description,
  href,
  action,
}: {
  title: string;
  icon: typeof BookOpen;
  description: string;
  href: string;
  action: string;
}) {
  return <section className="min-w-0 rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
    <header className="mb-3 flex items-center gap-2.5 border-b border-border pb-3"><Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><h2 className="font-editorial text-lg leading-tight tracking-tight">{title}</h2></header>
    <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
    <Link href={href} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline decoration-primary/30 underline-offset-4">{action}<ArrowRight aria-hidden="true" className="size-4" /></Link>
  </section>;
}

function formatAudioTime(totalSeconds: number) {
  const total = Math.floor(Math.max(0, totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function RecentAlertActivity({ alerts }: { alerts: AlertItem[] }) {
  const events = alerts.flatMap((alert) => alert.history.map((event) => ({ ...event, alertName: alert.name })))
    .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))
    .slice(0, 5);
  return <DashboardSection id="recent-activity-title" title="Recent activity" icon={Activity} state={{ status: "ready", data: events }} emptyMessage="The alerts service has not returned any recent activity." endpoint="GET /api/v1/alerts" action={{ href: "/app/alerts", label: "Alerts" }}>
    {(items) => <><p className="mb-2 text-xs text-muted-foreground">Events reported by your alerts service.</p><ul className="divide-y divide-border">{items.map((event) => <li key={`${event.alertName}-${event.id}`} className="py-3 first:pt-1 last:pb-1"><p className="text-sm leading-relaxed">{event.message}</p><p className="mt-1 text-xs text-muted-foreground">{event.alertName} · {formatDiscoverDate(event.occurredAt)}</p></li>)}</ul></>}
  </DashboardSection>;
}

export function OverviewInteractions({ developmentFixtures }: { developmentFixtures: DashboardFixtures | null }) {
  const account = useShellAccountProfile();
  const [refreshKey, setRefreshKey] = useState(0);
  const [data, setData] = useState<DashboardStates>(loadingStates);

  useEffect(() => {
    const controller = new AbortController();
    setData(loadingStates);

    function load<K extends keyof DashboardData>(key: K, url: string, parse: (value: unknown) => DashboardData[K] | null) {
      void requestData(url, controller.signal, parse)
        .then((result) => setData((current) => ({ ...current, [key]: { status: "ready", data: result } } as DashboardStates)))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const reason = error instanceof Error ? error.message : "request";
          setData((current) => ({ ...current, [key]: { status: "error", message: reason === "response" ? "The service returned unreadable data. No examples are substituted." : fetchError(Number(reason)) } } as DashboardStates));
        });
    }

    load("feed", "/api/v1/discover?sort=recent", parseFeed);
    load("research", "/api/v1/research", parseResearch);
    load("documents", "/api/v1/documents?", (value) => parseDocumentList(value)?.items ?? null);
    load("listening", "/api/v1/audio/library?", parseListening);
    load("saved", "/api/v1/library?", (value) => parsePersonalLibrary(value)?.items ?? null);
    load("alerts", "/api/v1/alerts", (value) => parseAlertWorkspace(value)?.alerts ?? null);

    return () => controller.abort();
  }, [refreshKey]);

  const alerts = data.alerts;
  const greetingName = account?.fullName.trim().split(/\s+/)[0];

  return <div className="page-container py-page">
    <PageHeader
      eyebrow="Your space"
      title={greetingName ? `Welcome, ${greetingName}` : "Your overview"}
      description="A clear view of recent information and the work you can pick up next. Dashboard content comes from your connected workspace services."
      actions={<Button type="button" variant="outline" disabled={Object.values(data).some((section) => section.status === "loading")} onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw aria-hidden="true" />Refresh overview</Button>}
    />

    <section aria-labelledby="quick-actions-title" className="mt-6 rounded-lg border border-border bg-muted/20 p-4 sm:flex sm:items-center sm:justify-between sm:gap-5 sm:px-5">
      <div className="mb-3 sm:mb-0"><h2 id="quick-actions-title" className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Start here</h2><p className="mt-1 text-sm text-muted-foreground">Shortcuts to available workspace tools.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <GlobalSearchShortcutButton label="Search workspace" showHint={false} />
        <Button asChild variant="outline"><Link href="/app/research"><Microscope aria-hidden="true" />Start research</Link></Button>
        <Button asChild variant="outline"><Link href="/app/documents#document-upload"><FileText aria-hidden="true" />Upload a document</Link></Button>
      </div>
    </section>

    <div className="mt-6 grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.85fr)] lg:gap-5">
      <div className="min-w-0 space-y-4">
        <DashboardSection id="information-feed-title" title="Latest information" icon={BookOpen} state={data.feed} endpoint="GET /api/v1/discover" action={{ href: "/app/discover", label: "Discover" }} emptyMessage="The discovery service returned no recent stories.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 5).map((item) => <li key={item.id} className="py-3 first:pt-1 last:pb-1"><article><div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><p className="min-w-0 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]"><StorySourceLink name={item.sourceName} sourceId={item.sourceId} /></p>{item.topicName && (item.topicId ? <Link href={`/app/topics/${encodeURIComponent(item.topicId)}`} className="min-w-0 break-words text-xs text-primary underline decoration-primary/30 underline-offset-2 [overflow-wrap:anywhere]">{item.topicName}</Link> : <span className="text-xs text-muted-foreground">{item.topicName}</span>)}</div><div className="text-muted-foreground"><StoryDates publishedAt={item.publishedAt} retrievedAt={item.retrievedAt} /></div>{item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs underline decoration-border underline-offset-2">Visit source website</a> : <p className="mt-1 text-xs text-muted-foreground">Source website URL not provided</p>}{item.articleUrl ? <a href={item.articleUrl} target="_blank" rel="noreferrer" className="ml-3 mt-1 inline-block text-xs underline decoration-border underline-offset-2">Read original</a> : <p className="mt-1 text-xs text-muted-foreground">Original story URL not provided</p>}<p className="mt-1 text-xs text-muted-foreground">Freshness: {item.freshnessLabel ?? "not provided"}</p><h3 className="mt-1 break-words text-sm font-medium leading-snug [overflow-wrap:anywhere]"><Link href={`/app/articles/${encodeURIComponent(item.id)}`} className="break-words underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]">{item.title}</Link></h3>{item.excerpt && <p className="mt-1.5 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{item.excerpt}</p>}</article></li>)}</ul>}
        </DashboardSection>

        <DashboardSection id="recent-research-title" title="Recent research" icon={Microscope} state={data.research} endpoint="GET /api/v1/research" action={{ href: "/app/research", label: "All research" }} emptyMessage="No research tasks have been returned yet. Start a research task when you are ready.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 4).map((item) => <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-1 last:pb-1"><div className="min-w-0"><Link href={`/app/research?taskId=${encodeURIComponent(item.id)}`} className="break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{item.question}</Link><p className="mt-1 text-xs text-muted-foreground">{formatDiscoverDate(item.createdAt)}</p></div><span className="rounded-full border border-border px-2 py-0.5 text-[11px] capitalize text-muted-foreground">{item.status.replaceAll("_", " ")}</span></li>)}</ul>}
        </DashboardSection>

        <DashboardSection id="recent-documents-title" title="Recent documents" icon={FileText} state={data.documents} endpoint="GET /api/v1/documents" action={{ href: "/app/documents", label: "All documents" }} emptyMessage="No documents have been returned for your account yet.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 4).map((item) => <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-1 last:pb-1"><div className="min-w-0"><Link href={`/app/documents/${encodeURIComponent(item.id)}`} className="break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{item.name}</Link><p className="mt-1 text-xs text-muted-foreground">{item.mimeType} · {formatDiscoverDate(item.createdAt)}</p></div><span className="rounded-full border border-border px-2 py-0.5 text-[11px] capitalize text-muted-foreground">{item.status.replaceAll("_", " ")}</span></li>)}</ul>}
        </DashboardSection>

        <DashboardSection id="saved-resources-title" title="Saved resources" icon={Bookmark} state={data.saved} endpoint="GET /api/v1/library" action={{ href: "/app/library", label: "Library" }} emptyMessage="No saved resources have been returned yet. Save a story or report to keep it close.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 4).map((item) => <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-1 last:pb-1"><Link href={resourceHref(item)} className="min-w-0 break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{item.title}</Link><span className="text-xs capitalize text-muted-foreground">{item.resourceType} · {formatDiscoverDate(item.savedAt)}</span></li>)}</ul>}
        </DashboardSection>
      </div>

      <aside aria-label="Continue and monitor" className="min-w-0 space-y-4">
        <DashboardSection id="continue-listening-title" title="Continue listening" icon={AudioLines} state={data.listening} endpoint="GET /api/v1/audio/library" action={{ href: "/app/listen", label: "Audio library" }} emptyMessage="There is no unfinished listening progress to resume.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 3).map((item) => <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"><div className="min-w-0"><p className="break-words text-sm font-medium">{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{item.resource.title}</p><p className="mt-1 text-xs tabular-nums text-muted-foreground">Resume at {formatAudioTime(item.positionSeconds)}{item.durationSeconds ? ` of ${formatAudioTime(item.durationSeconds)}` : ""}</p></div><ResumeAudioButton asset={item} /></li>)}</ul>}
        </DashboardSection>

        <UnsupportedSection title="Continue reading" icon={BookOpen} description="Reading progress is not reported by a connected service, so this overview does not guess where you left off." href="/app/discover" action="Browse recent stories" />

        <DashboardSection id="monitoring-topics-title" title="Monitoring alerts" icon={Bell} state={alerts} endpoint="GET /api/v1/alerts" action={{ href: "/app/alerts", label: "Manage" }} emptyMessage="No monitoring alerts have been returned yet.">
          {(items) => <ul className="divide-y divide-border">{items.slice(0, 4).map((item) => <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"><div className="min-w-0"><p className="break-words text-sm font-medium">{item.topic ?? item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.name}</p></div><span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] capitalize text-muted-foreground">{item.status}</span></li>)}</ul>}
        </DashboardSection>

        {alerts.status === "loading" && <DashboardSection id="recent-activity-title" title="Recent activity" icon={Activity} state={alerts} emptyMessage="Loading alert activity." />}
        {alerts.status === "error" && <DashboardSection id="recent-activity-title" title="Recent activity" icon={Activity} state={alerts} endpoint="GET /api/v1/alerts" emptyMessage="No recent alert activity was returned." />}
        {alerts.status === "ready" && <RecentAlertActivity alerts={alerts.data} />}

        <section aria-labelledby="trending-topics-title" className="min-w-0 rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
          <header className="mb-3 flex items-center gap-2.5 border-b border-border pb-3"><TrendingUp aria-hidden="true" className="size-4 text-muted-foreground" /><h2 id="trending-topics-title" className="font-editorial text-lg leading-tight tracking-tight">Trending information</h2></header>
          <p className="text-sm leading-relaxed text-muted-foreground">No ranked trend source is connected. Popularity is not inferred from story counts or sample data.</p>
          <Link href="/app/discover" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline decoration-primary/30 underline-offset-4">Explore the information feed<ArrowRight aria-hidden="true" className="size-4" /></Link>
        </section>
      </aside>
    </div>

    {developmentFixtures && <details className="mt-6 rounded-lg border border-warning/40 bg-warning/5 p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-semibold">Development fixtures · fictional examples, not workspace data</summary>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">This isolated preview is only for checking sample content. It is not mixed into live dashboard sections and is never sent in production.</p>
      <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-muted-foreground">
        {developmentFixtures.news[0] && <li>{developmentFixtures.news[0].title}</li>}
        {developmentFixtures.recentResearch[0] && <li>{developmentFixtures.recentResearch[0].title}</li>}
        {developmentFixtures.documents[0] && <li>{developmentFixtures.documents[0].title}</li>}
      </ul>
    </details>}
  </div>;
}
