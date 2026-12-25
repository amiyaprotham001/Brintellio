"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, AudioLines, RefreshCw } from "lucide-react";
import { fetchApi as fetch } from "@/lib/api/client";
import { StoryDates, StorySourceLink } from "@/components/discover/story-provenance";
import { useShellAccountProfile } from "@/components/shell/application-shell";
import { GlobalSearchShortcutButton } from "@/components/shell/global-search";
import { Button } from "@/components/ui/button";
import { parseAlertWorkspace, type AlertItem } from "@/lib/alerts/contracts";
import { parseAudioLibrary, type AudioLibrary, type AudioResourceType } from "@/lib/audio/contracts";
import { formatDiscoverDate, isRecord, parseDiscoverStory, validDate, type DiscoverStory } from "@/lib/discover/contracts";
import { documentStatusLabel, parseDocumentList, type DocumentItem } from "@/lib/documents/contracts";
import { parsePersonalLibrary, type LibrarySavedItem } from "@/lib/library/contracts";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";
import { parsePersonalWorkspace, type PersonalWorkspace } from "@/lib/workspace/contracts";
import { workspaceApiPrefix } from "@/lib/workspace/client";

type LoadState<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; message: string };
type ResearchItem = { id: string; question: string; status: string; createdAt: string };
type OverviewData = {
  workspace: PersonalWorkspace;
  research: ResearchItem[];
  documents: DocumentItem[];
  saved: LibrarySavedItem[];
  listening: AudioLibrary;
  feed: DiscoverStory[];
  alerts: AlertItem[];
};
type OverviewStates = { [K in keyof OverviewData]: LoadState<OverviewData[K]> };

const loadingStates: OverviewStates = {
  workspace: { status: "loading" }, research: { status: "loading" }, documents: { status: "loading" },
  saved: { status: "loading" }, listening: { status: "loading" }, feed: { status: "loading" }, alerts: { status: "loading" },
};

const serviceLabels: { key: keyof OverviewData; label: string }[] = [
  { key: "workspace", label: "Personal workspace" }, { key: "research", label: "Research" },
  { key: "documents", label: "Documents" }, { key: "saved", label: "Library" },
  { key: "listening", label: "Listening history" }, { key: "feed", label: "Discover" }, { key: "alerts", label: "Alerts" },
];

function encodable(value: string) {
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function navigableId(value: string) {
  return Boolean(value.trim()) && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/.test(value) && encodable(value);
}

function parseFeed(value: unknown): DiscoverStory[] | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || !(value.page.nextCursor === null || typeof value.page.nextCursor === "string")) return null;
  const items = value.data.map(parseDiscoverStory);
  if (items.some((item) => !item || !navigableId(item.id) || !item.title.trim() || (item.sourceName && !encodable(item.sourceName)) || (item.sourceId && !encodable(item.sourceId)))) return null;
  return items as DiscoverStory[];
}

function parseResearch(value: unknown): ResearchItem[] | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || !(value.page.nextCursor === null || typeof value.page.nextCursor === "string")) return null;
  const items: ResearchItem[] = [];
  for (const item of value.data) {
    if (!isRecord(item) || !isNavigableResearchTaskId(item.id) || typeof item.question !== "string" || !item.question.trim() || typeof item.status !== "string") return null;
    const createdAt = validDate(item.createdAt);
    if (!createdAt) return null;
    items.push({ id: item.id, question: item.question, status: item.status, createdAt });
  }
  return items;
}

function parseWorkspace(value: unknown) {
  const workspace = parsePersonalWorkspace(value);
  return workspace && navigableId(workspace.id) && workspace.projects.every((project) => navigableId(project.id)) ? workspace : null;
}

function parseSaved(value: unknown) {
  const library = parsePersonalLibrary(value);
  if (!library || library.items.some((item) => item.resourceType === "research" ? !isNavigableResearchTaskId(item.resourceId) : !navigableId(item.resourceId))) return null;
  return library.items;
}

function errorMessage(reason: string, workspace: boolean) {
  if (reason === "401") return "Your session could not be verified. Sign in again.";
  if (reason === "403") return "This service is not available to your account.";
  if (reason === "404") return workspace ? "Your personal workspace was not found or is unavailable." : "This service is unavailable.";
  if (reason === "429") return "This service is busy. Try again shortly.";
  if (reason === "response") return "The service returned unreadable data.";
  return "This service could not be reached or did not respond successfully.";
}

async function requestData<T>(url: string, signal: AbortSignal, parse: (value: unknown) => T | null): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!response.ok) throw new Error(String(response.status));
  let payload: unknown;
  try { payload = await response.json(); } catch { throw new Error("response"); }
  const parsed = parse(payload);
  if (parsed === null) throw new Error("response");
  return parsed;
}

function resourceHref(type: LibrarySavedItem["resourceType"] | AudioResourceType, resourceId: string) {
  const id = encodeURIComponent(resourceId);
  if (type === "article") return `/app/articles/${id}`;
  if (type === "document") return `/app/documents/${id}`;
  if (type === "topic") return `/app/topics/${id}`;
  if (type === "generated") return "/app/listen";
  return `/app/research?taskId=${id}`;
}

function formatAudioTime(seconds: number) {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}

function Section({ id, title, href, linkLabel, children }: { id: string; title: string; href: string; linkLabel: string; children: ReactNode }) {
  return <section aria-labelledby={id} className="min-w-0 border-t border-border py-6 sm:py-7">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
      <h2 id={id} className="font-editorial text-2xl tracking-tight">{title}</h2>
      <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline decoration-primary/30 underline-offset-4">{linkLabel}<ArrowRight aria-hidden="true" className="size-4" /></Link>
    </div>
    {children}
  </section>;
}

export function OverviewInteractions() {
  const account = useShellAccountProfile();
  const [refreshKey, setRefreshKey] = useState(0);
  const [data, setData] = useState<OverviewStates>(loadingStates);

  useEffect(() => {
    const controller = new AbortController();
    setData(loadingStates);
    function load<K extends keyof OverviewData>(key: K, url: string, parse: (value: unknown) => OverviewData[K] | null) {
      void requestData(url, controller.signal, parse)
        .then((result) => {
          if (!controller.signal.aborted) setData((current) => ({ ...current, [key]: { status: "ready", data: result } } as OverviewStates));
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const reason = error instanceof Error ? error.message : "network";
          setData((current) => ({ ...current, [key]: { status: "error", message: errorMessage(reason, key === "workspace") } } as OverviewStates));
        });
    }
    load("workspace", `${workspaceApiPrefix()}/workspaces/personal`, parseWorkspace);
    load("research", "/api/v1/research", parseResearch);
    load("documents", "/api/v1/documents?", (value) => {
      const items = parseDocumentList(value)?.items;
      return items && items.every((item) => navigableId(item.id)) ? items : null;
    });
    load("saved", "/api/v1/library?", parseSaved);
    load("listening", "/api/v1/audio/library?", parseAudioLibrary);
    load("feed", "/api/v1/discover?sort=recent", parseFeed);
    load("alerts", "/api/v1/alerts", (value) => parseAlertWorkspace(value)?.alerts ?? null);
    return () => controller.abort();
  }, [refreshKey]);

  const loading = Object.values(data).some((state) => state.status === "loading");
  const failures = serviceLabels.filter(({ key }) => data[key].status === "error");
  const workspace = data.workspace.status === "ready" ? data.workspace.data : null;
  const research = data.research.status === "ready" ? data.research.data : [];
  const documents = data.documents.status === "ready" ? data.documents.data : [];
  const saved = data.saved.status === "ready" ? data.saved.data : [];
  const listening = data.listening.status === "ready" ? data.listening.data.continueListening : [];
  const feed = data.feed.status === "ready" ? data.feed.data : [];
  const alerts = data.alerts.status === "ready" ? data.alerts.data : [];
  const hasRows = Boolean(workspace?.projects.length || research.length || documents.length || saved.length || feed.length || alerts.length);
  const hasContent = hasRows || listening.length > 0;
  const greetingName = account?.fullName.trim().split(/\s+/)[0];

  return <div className="page-container py-page">
    <header className="grid gap-7 border-b border-border pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.72fr)] lg:items-end lg:gap-12">
      <div className="min-w-0">
        <p className="type-metadata font-medium text-primary">Your information workspace</p>
        <h1 className="type-title mt-3 break-words font-editorial leading-tight tracking-tight">{greetingName ? `Welcome, ${greetingName}` : "Your overview"}</h1>
        <p className="mt-4 max-w-reading text-sm leading-7 text-muted-foreground sm:text-base">A place to find information, follow your work and return to what matters. Your overview shows only what connected services provide.</p>
      </div>
      <div className="min-w-0 border-l-2 border-primary bg-muted/30 p-5 sm:p-6">
        <p className="font-editorial text-xl tracking-tight">Start with a question</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Search your workspace when the search service is available.</p>
        <GlobalSearchShortcutButton label="Search workspace" variant="default" showHint={false} className="mt-4 max-w-full" />
      </div>
    </header>

    {loading && <p role="status" className="mt-6 text-sm text-muted-foreground">Checking your workspace services...</p>}
    {!loading && !hasContent && <section aria-labelledby="first-use-title" className="py-8">
      <p className="type-metadata text-muted-foreground">A clear place to begin</p>
      <h2 id="first-use-title" className="mt-2 font-editorial text-2xl tracking-tight">Your workspace, at your pace.</h2>
      <p className="mt-3 max-w-reading text-sm leading-7 text-muted-foreground">Projects, saved knowledge and listening progress appear here when returned by their services. Explore an area below to get started.</p>
    </section>}

    {listening.length > 0 && <section aria-labelledby="continue-title" className="mt-7 rounded-lg border border-primary/20 bg-primary/5 p-5 sm:p-6">
      <p className="type-metadata text-primary">Pick up where you left off</p><h2 id="continue-title" className="mt-1 font-editorial text-2xl tracking-tight">Continue listening</h2>
      <ul className="mt-3 divide-y divide-border">{listening.slice(0, 3).map((item) => {
        const validResource = item.resource.type === "generated" || (item.resource.type === "research" ? isNavigableResearchTaskId(item.resource.id) : navigableId(item.resource.id));
        return <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="break-words text-sm font-semibold [overflow-wrap:anywhere]"><AudioLines aria-hidden="true" className="mr-2 inline size-4 text-primary" />{item.title}</p><p className="mt-1 break-words text-xs text-muted-foreground">{validResource ? <Link href={resourceHref(item.resource.type, item.resource.id)} className="underline underline-offset-2">{item.resource.title}</Link> : item.resource.title} · Saved at overview load: {formatAudioTime(item.positionSeconds)}{item.durationSeconds ? ` of ${formatAudioTime(item.durationSeconds)}` : ""}</p></div><Link href="/app/listen" aria-label={`Open Listen for ${item.title}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">Open Listen</Link></li>;
      })}</ul>
    </section>}

    {hasRows && <div className="mt-7 grid min-w-0 gap-x-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.85fr)]">
      <div className="min-w-0">
        {workspace && workspace.projects.length > 0 && <Section id="projects-title" title="Projects" href="/app/workspace" linkLabel="Open workspace"><ul className="mt-1 divide-y divide-border">{workspace.projects.slice(0, 4).map((project) => <li key={project.id} className="py-4"><Link href={`/app/workspace/projects/${encodeURIComponent(project.id)}?workspaceId=${encodeURIComponent(workspace.id)}`} className="break-words text-sm font-semibold underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]">{project.name}</Link>{project.description && <p className="mt-1 max-w-reading whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{project.description}</p>}<p className="mt-1 text-xs text-muted-foreground">{project.updatedAt ? `Updated ${formatDiscoverDate(project.updatedAt)}` : "Update date not provided"}</p></li>)}</ul></Section>}
        {research.length > 0 && <Section id="research-title" title="Recent research" href="/app/research" linkLabel="All research"><p className="mt-1 text-xs text-muted-foreground">Items returned by the research service.</p><ul className="mt-2 divide-y divide-border">{[...research].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 4).map((item) => <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-4"><div className="min-w-0"><Link href={`/app/research?taskId=${encodeURIComponent(item.id)}`} className="break-words text-sm font-semibold underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]">{item.question}</Link><p className="mt-1 text-xs text-muted-foreground">{formatDiscoverDate(item.createdAt)}</p></div><span className="text-xs capitalize text-muted-foreground">{item.status.replaceAll("_", " ")}</span></li>)}</ul></Section>}
        {documents.length > 0 && <Section id="documents-title" title="Recent documents" href="/app/documents" linkLabel="All documents"><ul className="mt-1 divide-y divide-border">{[...documents].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 4).map((item) => <li key={item.id} className="py-4"><Link href={`/app/documents/${encodeURIComponent(item.id)}`} className="break-words text-sm font-semibold underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]">{item.name}</Link><p className="mt-1 text-xs text-muted-foreground">{item.mimeType} · {formatDiscoverDate(item.createdAt)} · <span>{documentStatusLabel(item.status)}</span></p></li>)}</ul></Section>}
        {feed.length > 0 && <Section id="feed-title" title="Latest information" href="/app/discover" linkLabel="Explore Discover"><p className="mt-1 text-xs text-muted-foreground">Recent stories returned by Discover, not a ranking of importance.</p><ul className="mt-2 divide-y divide-border">{feed.slice(0, 4).map((item) => <li key={item.id} className="py-4"><article><p className="text-xs text-muted-foreground"><StorySourceLink name={item.sourceName} sourceId={item.sourceId} /></p><h3 className="mt-2 break-words font-editorial text-xl leading-snug [overflow-wrap:anywhere]"><Link href={`/app/articles/${encodeURIComponent(item.id)}`} className="underline decoration-border underline-offset-4 hover:text-primary">{item.title}</Link></h3>{item.excerpt && <p className="mt-2 max-w-reading break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">{item.excerpt}</p>}<div className="mt-2 text-xs text-muted-foreground"><StoryDates publishedAt={item.publishedAt} retrievedAt={item.retrievedAt} /></div>{item.articleUrl && <a href={item.articleUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center text-xs text-primary underline underline-offset-4">Read original</a>}</article></li>)}</ul></Section>}
      </div>
      <div className="min-w-0">
        {saved.length > 0 && <Section id="saved-title" title="Saved knowledge" href="/app/library" linkLabel="Open library"><ul className="mt-1 divide-y divide-border">{[...saved].sort((a, b) => (b.savedAt ? Date.parse(b.savedAt) : 0) - (a.savedAt ? Date.parse(a.savedAt) : 0)).slice(0, 4).map((item) => <li key={item.id} className="py-4"><Link href={resourceHref(item.resourceType, item.resourceId)} className="break-words text-sm font-semibold underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]">{item.title}</Link><p className="mt-1 text-xs capitalize text-muted-foreground">{item.resourceType}{item.savedAt && <> · Saved {formatDiscoverDate(item.savedAt)}</>}</p></li>)}</ul></Section>}
        {alerts.length > 0 && <Section id="alerts-title" title="Monitoring alerts" href="/app/alerts" linkLabel="Open alerts"><ul className="mt-1 divide-y divide-border">{alerts.slice(0, 4).map((item) => <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-2 py-4"><p className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]">{item.topic ?? item.name}</p><span className="text-xs capitalize text-muted-foreground">{item.status}</span></li>)}</ul></Section>}
      </div>
    </div>}

    <section aria-labelledby="availability-title" className="mt-6 border-t border-border py-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 id="availability-title" className="font-editorial text-xl">Service availability</h2>{failures.length > 0 ? <p role="alert" className="mt-2 text-sm text-muted-foreground">Some workspace services could not be loaded. No example data is substituted.</p> : <p className="mt-2 text-sm text-muted-foreground">{loading ? "Checking for service responses." : "Each area reflects the latest response received for this view."}</p>}</div><Button type="button" variant="outline" onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw aria-hidden="true" />Refresh overview</Button></div>
      <p className="mt-3 text-sm text-muted-foreground">Workspace data uses a same-origin service boundary. The backend BFF is enabled only after its approved origin and Supabase settings are configured; unavailable services do not substitute example data.</p>
      <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">{serviceLabels.map(({ key, label }) => {
        const state = data[key];
        const message = state.status === "loading" ? "Checking..." : state.status === "error" ? state.message : key === "workspace" ? (workspace?.projects.length ? "Projects returned." : "Workspace returned; no projects.") : key === "listening" ? (listening.length ? "Unfinished listening returned." : "No unfinished listening returned.") : Array.isArray(state.data) && state.data.length > 0 ? "Items returned." : "No items returned.";
        return <li key={key} className="break-words"><span className="font-medium">{label}:</span> <span className="text-muted-foreground">{message}</span></li>;
      })}</ul>
    </section>

    <details open className="mt-4 border-t border-border py-6">
      <summary className="cursor-pointer rounded-sm text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground"><h2 className="inline">Find your way</h2></summary>
      <p className="mt-3 max-w-reading text-sm leading-6 text-muted-foreground">Explore workspace areas and check their service availability.</p>
      <p className="mt-1 max-w-reading text-sm leading-6 text-muted-foreground">These links open the area; they do not imply its service is connected.</p>
      <nav aria-label="Explore Brintellio" className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm font-medium text-primary">
        {[{ label: "Discover", href: "/app/discover" }, { label: "Understand", href: "/app/research" }, { label: "Verify", href: "/app/verify" }, { label: "Listen", href: "/app/listen" }, { label: "Remember", href: "/app/library" }, { label: "Open personal workspace", href: "/app/workspace" }].map((item) => <Link key={item.href} href={item.href} className="inline-flex min-h-11 items-center underline decoration-primary/30 underline-offset-4">{item.label}</Link>)}
      </nav>
    </details>
  </div>;
}
