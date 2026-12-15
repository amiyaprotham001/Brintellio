"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverTimestamp, isRecord, optionalText, parseDiscoverStory, safeHttpUrl, type DiscoverStory } from "@/lib/discover/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";
import { sourceDirectoryHref, StoryDates, StorySourceLink } from "@/components/discover/story-provenance";

type SourceReliability = { label: string | null; value: string | null; methodology: string | null; assessedAt: string | null };
type DirectorySource = {
  id: string;
  name: string;
  type: string | null;
  domain: string | null;
  identifyingInformation: string | null;
  homepageUrl: string | null;
  reliability: SourceReliability | null;
  recentContent: DiscoverStory[];
};
type SourceResponse = { sources: DirectorySource[]; nextCursor: string | null };

function parseSource(value: unknown): DirectorySource | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim() || typeof value.name !== "string" || !value.name.trim()) return null;
  try { encodeURIComponent(value.id); encodeURIComponent(value.name); } catch { return null; }
  const reliability = isRecord(value.reliability) ? value.reliability : null;
  if (value.recentContent != null && !Array.isArray(value.recentContent)) return null;
  const recentContent = Array.isArray(value.recentContent) ? value.recentContent.map(parseDiscoverStory) : [];
  if (recentContent.some((story) => story === null)) return null;
  return {
    id: value.id,
    name: value.name,
    type: optionalText(value.type),
    domain: optionalText(value.domain),
    identifyingInformation: optionalText(value.identifyingInformation),
    homepageUrl: safeHttpUrl(value.homepageUrl),
    reliability: reliability ? {
      label: optionalText(reliability.label),
      value: optionalText(reliability.value),
      methodology: optionalText(reliability.methodology),
      assessedAt: typeof reliability.assessedAt === "string" && Number.isFinite(Date.parse(reliability.assessedAt)) ? reliability.assessedAt : null,
    } : null,
    recentContent: recentContent as DiscoverStory[],
  };
}

function parseSourceResponse(value: unknown): SourceResponse | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page)) return null;
  const sources = value.data.map(parseSource);
  const nextCursor = value.page.nextCursor;
  if (sources.some((source) => source === null) || (nextCursor !== null && typeof nextCursor !== "string")) return null;
  return { sources: sources as DirectorySource[], nextCursor: nextCursor as string | null };
}

function sourceUrl(query: string, type: string, cursor: string | null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (type.trim()) params.set("type", type.trim());
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/sources?${params.toString()}`;
}

function errorMessage(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "The source directory is unavailable or could not be found.";
  if (reason === "session") return "Your session could not be verified. Sign in again to browse sources.";
  if (reason === "permission") return "Your account is not permitted to browse the source directory.";
  if (reason === "response") return "The source directory returned an unreadable response.";
  return "Sources could not be loaded. Try again.";
}

function SourceRecentItem({ story, sourceName, sourceId }: { story: DiscoverStory; sourceName: string; sourceId: string }) {
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <p className="min-w-0 max-w-full break-words text-sm leading-snug [overflow-wrap:anywhere]"><Link href={`/app/articles/${encodeURIComponent(story.id)}`} className="min-w-0 max-w-full break-words underline decoration-border underline-offset-4 [overflow-wrap:anywhere]">{story.title}</Link></p>
      <p className="mt-1 text-sm text-muted-foreground">Source: <StorySourceLink name={story.sourceName ?? sourceName} sourceId={story.sourceId ?? sourceId} /></p>
      <div className="mt-1 text-muted-foreground"><StoryDates publishedAt={story.publishedAt} retrievedAt={story.retrievedAt} /></div>
      <p className="mt-1 text-sm text-muted-foreground">Freshness: {story.freshnessLabel ?? "not provided"}</p>
      {story.sourceUrl ? <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block max-w-full break-words text-sm underline decoration-border underline-offset-2 [overflow-wrap:anywhere]">Visit source website</a> : <p className="mt-1 text-sm text-muted-foreground">Source website URL not provided</p>}
      {story.articleUrl ? <a href={story.articleUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block max-w-full break-words text-sm underline decoration-border underline-offset-2 [overflow-wrap:anywhere]">Read original</a> : <p className="mt-1 text-sm text-muted-foreground">Original story URL not provided</p>}
      {story.topicId && story.topicName && <Link href={`/app/topics/${encodeURIComponent(story.topicId)}`} className="mt-1 inline-block text-sm underline decoration-border underline-offset-2">Topic: {story.topicName}</Link>}
    </li>
  );
}

export function SourceDirectory() {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const urlFilters = { query: (searchParams.get("q") ?? "").slice(0, 200), type: (searchParams.get("type") ?? "").slice(0, 80) };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [sources, setSources] = useState<DirectorySource[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const loadedContext = useRef<{ key: string; page: number } | null>(null);

  useEffect(() => {
    if (!ready) return;
    const filters = JSON.parse(urlFilterKey) as { query: string; type: string };
    setQuery(filters.query);
    setType(filters.type);
  }, [ready, urlFilterKey]);

  useEffect(() => {
    if (!ready) return;
    const filters = JSON.parse(urlFilterKey) as { query: string; type: string };
    const controller = new AbortController();
    const continuing = loadedContext.current?.key === urlFilterKey && urlPage.page > loadedContext.current.page;
    if (!continuing) {
      loadedContext.current = null;
      setSources([]);
      setNextCursor(null);
      setStatus("loading");
      setLoadingMore(false);
    } else {
      setLoadingMore(true);
    }
    setMoreError("");
    setError("");
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const response = await fetch(sourceUrl(filters.query, filters.type, cursor), { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      const result = parseSourceResponse(await response.json());
      if (!result) throw new Error("response");
      return result;
    }, (current, incoming) => ({ sources: [...current.sources, ...incoming.sources], nextCursor: incoming.nextCursor }))
      .then(({ result, loadedPages, cursorLoop }) => {
        if (controller.signal.aborted) return;
        setSources(result.sources);
        loadedContext.current = { key: urlFilterKey, page: loadedPages };
        setNextCursor(cursorLoop ? null : result.nextCursor);
        if (cursorLoop) setMoreError("The source directory returned a repeated pagination cursor. Refresh to try again.");
        setStatus("ready");
        setLoadingMore(false);
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setLoadingMore(false);
        if (continuing) {
          setMoreError(`The next page could not be loaded. ${errorMessage(cause)}`);
          setStatus("ready");
        } else {
          setError(errorMessage(cause));
          setStatus("error");
        }
      });
    return () => controller.abort();
  }, [ready, urlFilterKey, search, urlPage.page, refreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  useEffect(() => {
    if (status !== "ready" || !window.location.hash) return;
    try {
      document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView?.({ block: "start" });
    } catch {
      // Malformed fragments are not valid source identifiers.
    }
  }, [status, sources]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(search);
    params.delete("q");
    params.delete("type");
    if (query.trim()) params.set("q", query.trim());
    if (type.trim()) params.set("type", type.trim());
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadMore() {
    if (moreError && urlPage.page > 1) {
      setLoadingMore(true);
      setMoreError("");
      setRefreshKey((key) => key + 1);
      return;
    }
    if (!nextCursor || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    setMoreError("");
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  function clearFilters() {
    setQuery("");
    setType("");
    const params = new URLSearchParams(search);
    params.delete("q");
    params.delete("type");
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  return (
    <div className="page-container min-w-0 py-8 [overflow-wrap:anywhere] sm:py-10 lg:py-12">
      <PageHeader eyebrow="Knowledge" title="Source directory" description="Browse attributed sources and the metadata available for each one." actions={<Button type="button" variant="outline" onClick={() => setRefreshKey((key) => key + 1)} disabled={status === "loading"}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />} Refresh sources</Button>} />

      <form onSubmit={applyFilters} className="mt-7 grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,0.45fr)_auto] sm:items-end sm:p-5" aria-label="Source filters">
        <label className="space-y-1.5"><span className="text-xs font-medium">Search sources</span><span className="relative block"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={200} placeholder="Name, domain, or description" className="pl-9" /></span></label>
        <label className="space-y-1.5"><span className="text-xs font-medium">Source type</span><Input value={type} onChange={(event) => setType(event.target.value)} maxLength={80} placeholder="Any type" /></label>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button><Button type="submit" disabled={status === "loading"}><Search aria-hidden="true" /> Search sources</Button></div>
      </form>

      <section aria-label="Sources" aria-busy={status === "loading"} className="mt-7">
        {status === "loading" && <div role="status" className="border-y border-border py-6"><span className="sr-only">Loading sources...</span><div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse"><div className="h-6 w-1/2 rounded bg-muted" /><div className="h-4 w-1/3 rounded bg-muted" /><div className="h-4 w-3/4 rounded bg-muted" /></div></div>}
        {status === "error" && <div role="alert" className="rounded-md border border-destructive/30 px-4 py-7 text-center"><p className="text-sm">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}>Try again</Button></div>}
        {status === "ready" && !moreError && sources.length === 0 && <p className="rounded-md border border-border px-4 py-9 text-center text-sm text-muted-foreground">{nextCursor ? "No sources on this page. More results may be available." : "No sources match this search."}</p>}
        {status === "ready" && sources.length > 0 && <ul className="divide-y divide-border border-y border-border">{sources.map((source) => {
          const homepageDomain = source.homepageUrl ? new URL(source.homepageUrl).hostname : null;
          const reliabilityLabel = source.reliability?.label && !/\d/.test(source.reliability.label) ? source.reliability.label : null;
          const reliabilityValue = source.reliability?.value && !/\d/.test(source.reliability.value) ? source.reliability.value : null;
          const numericReliability = Boolean((source.reliability?.label && /\d/.test(source.reliability.label)) || (source.reliability?.value && /\d/.test(source.reliability.value)));
          return (
            <li key={source.id}><article id={`source-${source.id}`} className="scroll-mt-24 py-6 [overflow-wrap:anywhere] sm:py-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                   <h2 className="font-editorial text-xl tracking-tight"><Link href={sourceDirectoryHref(source.name, source.id)} className="underline decoration-transparent underline-offset-4 hover:decoration-current focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{source.name}</Link></h2>
                  <p className="mt-1 text-sm text-muted-foreground">{source.type ?? "Source type not provided"}</p>
                  <dl className="mt-3 grid gap-x-5 gap-y-2 text-sm sm:grid-cols-2">
                    <div><dt className="inline text-muted-foreground">Domain: </dt><dd className="inline">{source.domain ?? homepageDomain ?? "Domain not provided"}</dd></div>
                    {source.identifyingInformation && <div><dt className="inline text-muted-foreground">Details: </dt><dd className="inline">{source.identifyingInformation}</dd></div>}
                  </dl>
                </div>
                {source.homepageUrl && <a href={source.homepageUrl} target="_blank" rel="noreferrer" className="max-w-full text-sm underline decoration-border underline-offset-4 [overflow-wrap:anywhere]">Visit source website ({homepageDomain})</a>}
              </div>
              <section aria-label={`Reliability metadata for ${source.name}`} className="mt-4 border-t border-border pt-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Reliability metadata</h3>
                {source.reliability && (source.reliability.label || source.reliability.value || source.reliability.methodology || source.reliability.assessedAt) ? <div className="mt-2 text-sm">
                  {(reliabilityLabel || reliabilityValue) && <p>{reliabilityLabel && <span className="font-medium">{reliabilityLabel}</span>}{reliabilityLabel && reliabilityValue && ": "}{reliabilityValue}</p>}
                  {numericReliability && <p>Numeric reliability scores are not shown because their verification is unavailable.</p>}
                  {source.reliability.methodology && <p className="mt-1 text-muted-foreground">Methodology: {source.reliability.methodology}</p>}
                  {source.reliability.assessedAt && <p className="mt-1 text-sm text-muted-foreground">Assessed {formatDiscoverTimestamp(source.reliability.assessedAt)}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">Metadata supplied by the source catalog; no independent assessment is implied.</p>
                </div> : <p className="mt-2 text-sm text-muted-foreground">No reliability metadata available.</p>}
              </section>
              <section aria-label={`Recent content from ${source.name}`} className="mt-4 border-t border-border pt-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Recent content</h3>
                {source.recentContent.length ? <ul className="divide-y divide-border">{source.recentContent.map((story) => <SourceRecentItem key={story.id} story={story} sourceName={source.name} sourceId={source.id} />)}</ul> : <p className="text-sm text-muted-foreground">No recent content available.</p>}
              </section>
            </article></li>
          );
        })}</ul>}
        {moreError && <p role="alert" className="mt-4 text-sm text-destructive">{moreError}</p>}
        {status === "ready" && nextCursor && urlPage.page < MAX_URL_PAGE && <div className="mt-5 text-center"><Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more..." : moreError ? "Retry loading sources" : "Load more sources"}</Button></div>}
      </section>
    </div>
  );
}
