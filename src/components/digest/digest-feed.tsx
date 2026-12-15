"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bookmark, Headphones, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { useAudioPlayerActions } from "@/components/audio";
import { formatDiscoverTimestamp, isRecord, parseDiscoverStory, safeHttpUrl, type DiscoverStory } from "@/lib/discover/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";
import { calendarDateRangeError } from "@/lib/research/schemas";
import { RelatedStoryGroup, sourceDirectoryHref, StoryDates } from "@/components/discover/story-provenance";

type Summary = { text: string; origin: "ai_generated" | "source_provided"; generatedAt: string | null };
type KeyPoints = { items: string[]; origin: "ai_generated" | "source_provided" };
type DigestEntry = { story: DiscoverStory; summary: Summary | null; keyPoints: KeyPoints | null; audioUrl: string | null };
type DigestSection = { id: string; label: string | null; entries: DigestEntry[] };
type DigestResponse = { sections: DigestSection[]; nextCursor: string | null };
type DigestFilters = { query: string; topic: string; source: string; from: string; to: string; groupBy: "none" | "day" | "week" };

const emptyFilters: DigestFilters = { query: "", topic: "", source: "", from: "", to: "", groupBy: "none" };

function parseSummary(value: unknown): Summary | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || typeof value.text !== "string" || (value.origin !== "ai_generated" && value.origin !== "source_provided")) return null;
  return {
    text: value.text,
    origin: value.origin,
    generatedAt: typeof value.generatedAt === "string" && Number.isFinite(Date.parse(value.generatedAt)) ? value.generatedAt : null,
  };
}

function parseKeyPoints(value: unknown): KeyPoints | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !Array.isArray(value.items) || !value.items.every((item) => typeof item === "string") || (value.origin !== "ai_generated" && value.origin !== "source_provided")) return null;
  return { items: value.items, origin: value.origin };
}

function parseEntry(value: unknown): DigestEntry | null {
  if (!isRecord(value)) return null;
  const story = parseDiscoverStory(value.story);
  if (!story) return null;
  const summary = parseSummary(value.summary);
  const keyPoints = parseKeyPoints(value.keyPoints);
  if ((value.summary != null && !summary) || (value.keyPoints != null && !keyPoints)) return null;
  return { story, summary, keyPoints, audioUrl: safeHttpUrl(value.audioUrl) };
}

function parseDigestResponse(value: unknown): DigestResponse | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.page)) return null;
  const nextCursor = value.page.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") return null;
  const groups = value.data.groups;
  const entries = value.data.entries;
  if (groups !== undefined) {
    if (!Array.isArray(groups)) return null;
    const sections = groups.map((group): DigestSection | null => {
      if (!isRecord(group) || typeof group.id !== "string" || typeof group.label !== "string" || !Array.isArray(group.entries)) return null;
      const parsedEntries = group.entries.map(parseEntry);
      if (parsedEntries.some((entry) => entry === null)) return null;
      return { id: group.id, label: group.label, entries: parsedEntries as DigestEntry[] };
    });
    if (sections.some((section) => section === null)) return null;
    return { sections: sections as DigestSection[], nextCursor: nextCursor as string | null };
  }
  if (entries !== undefined) {
    if (!Array.isArray(entries)) return null;
    const parsedEntries = entries.map(parseEntry);
    if (parsedEntries.some((entry) => entry === null)) return null;
    return { sections: [{ id: "ungrouped", label: null, entries: parsedEntries as DigestEntry[] }], nextCursor: nextCursor as string | null };
  }
  return null;
}

function digestUrl(filters: DigestFilters, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.topic.trim()) params.set("topic", filters.topic.trim());
  if (filters.source.trim()) params.set("source", filters.source.trim());
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.groupBy !== "none") params.set("groupBy", filters.groupBy);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/digests?${params.toString()}`;
}

async function requestDigest(filters: DigestFilters, cursor: string | null, signal: AbortSignal) {
  const response = await fetch(digestUrl(filters, cursor), { headers: { Accept: "application/json" }, signal });
  if (!response.ok) {
    if (response.status === 404) throw new Error("unavailable");
    if (response.status === 401) throw new Error("session");
    if (response.status === 403) throw new Error("permission");
    if (response.status === 429) throw new Error("rate-limit");
    throw new Error("request");
  }
  const result = parseDigestResponse(await response.json());
  if (!result) throw new Error("response");
  return result;
}

function requestError(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "Digest is unavailable or could not be found. No digest content was returned.";
  if (reason === "session") return "Your session could not be verified. Sign in again to view your digest.";
  if (reason === "permission") return "Your account is not permitted to access this digest.";
  if (reason === "rate-limit") return "Digest is temporarily rate-limited. Try again shortly.";
  if (reason === "response") return "Digest returned an unreadable response. Try refreshing.";
  return "Your digest could not be loaded. Try again.";
}

function mergeSections(current: DigestSection[], incoming: DigestSection[]) {
  const next = [...current];
  for (const section of incoming) {
    const existingIndex = next.findIndex((item) => item.id === section.id);
    if (existingIndex < 0) next.push(section);
    else next[existingIndex] = { ...next[existingIndex], entries: [...next[existingIndex].entries, ...section.entries] };
  }
  return next;
}

function DigestCard({
  entry,
  onToggleSave,
  onListen,
  busy,
  saveError,
}: {
  entry: DigestEntry;
  onToggleSave: (entry: DigestEntry) => void;
  onListen: (entry: DigestEntry) => void;
  busy: boolean;
  saveError: string;
}) {
  const { story, summary, keyPoints } = entry;
  const saveButton = <Button type="button" variant="outline" size="sm" aria-label={busy ? `Updating saved status for ${story.title}` : story.savedItemId ? `Remove ${story.title} from saved items` : `Save ${story.title}`} onClick={story.savedItemId ? undefined : () => onToggleSave(entry)} disabled={busy}>
    {busy ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bookmark aria-hidden="true" className={story.savedItemId ? "fill-current" : undefined} />}
    {busy ? story.savedItemId ? "Removing..." : "Saving..." : story.savedItemId ? "Saved" : "Save"}
  </Button>;
  return (
    <article className="py-6 sm:py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Source article</p>
          <p className="mt-2 break-words text-sm font-medium text-muted-foreground [overflow-wrap:anywhere]">{story.sourceName ? <Link href={sourceDirectoryHref(story.sourceName, story.sourceId)} className="underline decoration-border underline-offset-2">{story.sourceName}</Link> : "Source not provided"}</p>
          <h3 className="mt-2 break-words font-editorial text-xl leading-snug tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
            <Link href={`/app/articles/${encodeURIComponent(story.id)}`} className="underline decoration-transparent underline-offset-4 hover:decoration-current">{story.title}</Link>
          </h3>
          <div className="mt-2 text-muted-foreground"><StoryDates publishedAt={story.publishedAt} retrievedAt={story.retrievedAt} /></div>
          <p className="mt-1 text-sm text-muted-foreground">Freshness: {story.freshnessLabel ?? "not provided"}</p>
          {story.sourceUrl ? <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline decoration-border underline-offset-2">Visit source website</a> : <p className="mt-2 text-sm text-muted-foreground">Source website URL not provided</p>}
          {story.topicId && story.topicName && <p className="mt-2 text-sm text-muted-foreground">Topic: <Link href={`/app/topics/${encodeURIComponent(story.topicId)}`} className="underline decoration-border underline-offset-2">{story.topicName}</Link></p>}
        </div>
        <div role="group" aria-label={`Quick actions for ${story.title}`} className="flex shrink-0 flex-wrap gap-2 sm:max-w-[45%] sm:justify-end">
          <Button asChild type="button" variant="outline" size="sm"><Link href={`/app/articles/${encodeURIComponent(story.id)}`}>Read article</Link></Button>
          {story.articleUrl ? <Button asChild type="button" variant="outline" size="sm"><a href={story.articleUrl} target="_blank" rel="noreferrer">Read original</a></Button> : <p className="self-center text-xs text-muted-foreground">Original story URL not provided</p>}
          {entry.audioUrl && <Button type="button" variant="outline" size="sm" onClick={() => onListen(entry)}><Headphones aria-hidden="true" /> Listen</Button>}
          {story.savedItemId ? <ConfirmationDialog trigger={saveButton} title="Remove saved story?" description="This removes the story from your private library. The source article is not deleted." confirmLabel="Remove saved story" onConfirm={() => onToggleSave(entry)} /> : saveButton}
        </div>
      </div>

      {summary && <section aria-label={`${summary.origin === "ai_generated" ? "AI-generated" : "Source-provided"} summary for ${story.title}`} className="mt-5 border-l-2 border-border pl-4 sm:pl-5">
        <h4 className="text-sm font-semibold tracking-wide">{summary.origin === "ai_generated" ? "AI-generated summary" : "Summary from source"}</h4>
        <p className="type-body mt-2 max-w-reading leading-relaxed">{summary.text}</p>
        {summary.origin === "ai_generated" && <p className="type-caption mt-3 border-t border-primary/15 pt-3">Generated interpretation, separate from the original publisher content.</p>}
        {summary.generatedAt && <p className="type-metadata mt-2">{summary.origin === "ai_generated" ? "Generated" : "Summary date"} {formatDiscoverTimestamp(summary.generatedAt)}</p>}
      </section>}

      {keyPoints && keyPoints.items.length > 0 && <section aria-label={`Key points for ${story.title}`} className="mt-4 border-t border-border pt-4">
        <h4 className="text-sm font-semibold">{keyPoints.origin === "ai_generated" ? "AI-generated key points" : "Key points from source"}</h4>
        <ul className="type-body mt-3 list-disc space-y-2 pl-5">{keyPoints.items.map((point, index) => <li key={`${index}-${point}`}>{point}</li>)}</ul>
      </section>}

      <RelatedStoryGroup stories={story.relatedStories} />
      {saveError && <p role="alert" className="mt-3 text-sm text-destructive">{saveError}</p>}
    </article>
  );
}

export function DigestFeed() {
  const { load, play } = useAudioPlayerActions();
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  const urlDateError = calendarDateRangeError(rawFrom, rawTo);
  const urlFilters: DigestFilters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    topic: (searchParams.get("topic") ?? "").slice(0, 100),
    source: (searchParams.get("source") ?? "").slice(0, 120),
    from: urlDateError ? "" : rawFrom,
    to: urlDateError ? "" : rawTo,
    groupBy: searchParams.get("groupBy") === "day" || searchParams.get("groupBy") === "week" ? searchParams.get("groupBy") as "day" | "week" : "none",
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [filters, setFilters] = useState<DigestFilters>(emptyFilters);
  const [sections, setSections] = useState<DigestSection[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [filterError, setFilterError] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const savingIdsRef = useRef(new Set<string>());
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const loadedContext = useRef<{ key: string; page: number } | null>(null);
  const saveRevision = useRef(0);
  const confirmedSaves = useRef(new Map<string, { revision: number; savedItemId: string | null }>());
  const reconciledRefresh = useRef(0);
  useEffect(() => { if (filterError) setAdvancedOpen(true); }, [filterError]);
  useEffect(() => {
    if (ready) {
      setFilters(JSON.parse(urlFilterKey) as DigestFilters);
      setFilterError(urlDateError?.message ?? "");
    }
  }, [ready, urlFilterKey, urlDateError?.message]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as DigestFilters;
    const controller = new AbortController();
    const continuing = loadedContext.current?.key === urlFilterKey && urlPage.page > loadedContext.current.page;
    const requestSaveRevision = saveRevision.current;
    if (!continuing) {
      loadedContext.current = null;
      setSections([]);
      setNextCursor(null);
      setStatus("loading");
      setLoadingMore(false);
    } else {
      setLoadingMore(true);
    }
    setMoreError("");
    setError("");
    void fetchCursorPages(urlPage.page, (cursor) => requestDigest(activeFilters, cursor, controller.signal), (current, incoming) => ({
      sections: mergeSections(current.sections, incoming.sections),
      nextCursor: incoming.nextCursor,
    }))
      .then(({ result, loadedPages, cursorLoop }) => {
        if (controller.signal.aborted) return;
        const explicitRefresh = refreshKey !== reconciledRefresh.current;
        reconciledRefresh.current = refreshKey;
        const saves = new Map(confirmedSaves.current);
        setSections(result.sections.map((section) => ({ ...section, entries: section.entries.map((entry) => {
          const saved = saves.get(entry.story.id);
          if (!saved) return entry;
          if (saved.revision <= requestSaveRevision && (explicitRefresh || entry.story.savedItemId === saved.savedItemId)) {
            confirmedSaves.current.delete(entry.story.id);
            return entry;
          }
          return { ...entry, story: { ...entry.story, savedItemId: saved.savedItemId } };
        }) })));
        loadedContext.current = { key: urlFilterKey, page: loadedPages };
        setNextCursor(cursorLoop ? null : result.nextCursor);
        if (cursorLoop) setMoreError("The digest service returned a repeated pagination cursor. Refresh to try again.");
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
          setMoreError(`The next page could not be loaded. ${requestError(cause)}`);
          setStatus("ready");
        } else {
          setError(requestError(cause));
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

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dateValidation = calendarDateRangeError(filters.from, filters.to);
    if (dateValidation) {
      setFilterError(dateValidation.message);
      return;
    }
    setFilterError("");
    const params = new URLSearchParams(search);
    for (const key of ["q", "topic", "source", "from", "to", "groupBy"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.topic.trim()) params.set("topic", filters.topic.trim());
    if (filters.source.trim()) params.set("source", filters.source.trim());
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.groupBy !== "none") params.set("groupBy", filters.groupBy);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadNextPage() {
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
    setFilterError("");
    setFilters(emptyFilters);
    const params = new URLSearchParams(search);
    for (const key of ["q", "topic", "source", "from", "to", "groupBy"]) params.delete(key);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  async function toggleSave(entry: DigestEntry) {
    const { story } = entry;
    if (savingIdsRef.current.has(story.id)) return;
    savingIdsRef.current.add(story.id);
    setSavingIds((current) => new Set(current).add(story.id));
    setSaveErrors((current) => ({ ...current, [story.id]: "" }));
    try {
      if (story.savedItemId) {
        const response = await fetch(`/api/v1/library/saved-items/${encodeURIComponent(story.savedItemId)}`, { method: "DELETE", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        if (response.status !== 204) throw new Error("unconfirmed");
        confirmedSaves.current.set(story.id, { revision: ++saveRevision.current, savedItemId: null });
        setSections((current) => current.map((section) => ({ ...section, entries: section.entries.map((item) => item.story.id === story.id ? { ...item, story: { ...item.story, savedItemId: null } } : item) })));
      } else {
        const response = await fetch("/api/v1/library/saved-items", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ resourceType: "article", resourceId: story.id }),
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        if (response.status !== 200 && response.status !== 201) throw new Error("unconfirmed");
        const payload: unknown = await response.json();
        const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
        if (!data || typeof data.id !== "string" || !data.id.trim()) throw new Error("response");
        confirmedSaves.current.set(story.id, { revision: ++saveRevision.current, savedItemId: data.id });
        setSections((current) => current.map((section) => ({ ...section, entries: section.entries.map((item) => item.story.id === story.id ? { ...item, story: { ...item.story, savedItemId: data.id as string } } : item) })));
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      const message = reason === "unavailable" ? "Saving stories is unavailable." : "The change could not be confirmed. Refresh the digest to check its saved state.";
      setSaveErrors((current) => ({ ...current, [story.id]: message }));
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(story.id);
        return next;
      });
      savingIdsRef.current.delete(story.id);
    }
  }

  function playAudio(entry: DigestEntry) {
    if (!entry.audioUrl) return;
    load({ url: entry.audioUrl, title: entry.story.title });
    void play();
  }

  return (
    <div className="page-container py-8 sm:py-10 lg:py-12">
      <PageHeader eyebrow="Intelligence" title="Digest" description="A concise view of sourced stories and clearly attributed summaries." actions={<Button type="button" variant="outline" onClick={() => setRefreshKey((key) => key + 1)} disabled={status === "loading"}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />} Refresh digest</Button>} />

      <form onSubmit={applyFilters} aria-label="Digest filters" className="mt-7 rounded-lg border border-border bg-card p-4 sm:p-5">
        <label className="block space-y-1.5"><span className="text-xs font-medium">Search digest</span><span className="relative block"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={filters.query} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} maxLength={200} placeholder="Search stories and summaries" className="pl-9" /></span></label>
        <details open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)} className="mt-4 border-t border-border pt-4">
          <summary className="cursor-pointer rounded-sm text-sm font-medium text-primary">More filters: topic, source, dates and grouping</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-1.5"><span className="text-xs font-medium">Topic</span><Input value={filters.topic} onChange={(event) => setFilters((current) => ({ ...current, topic: event.target.value }))} maxLength={100} placeholder="Any topic" /></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">Source</span><Input value={filters.source} onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))} maxLength={120} placeholder="Any source" /></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">From</span><Input type="date" value={filters.from} aria-invalid={Boolean(filterError) || undefined} aria-describedby={filterError ? "digest-date-error" : undefined} onChange={(event) => { setFilterError(""); setFilters((current) => ({ ...current, from: event.target.value })); }} /></label>
          <label className="space-y-1.5"><span className="text-xs font-medium">To</span><Input type="date" value={filters.to} aria-invalid={Boolean(filterError) || undefined} aria-describedby={filterError ? "digest-date-error" : undefined} onChange={(event) => { setFilterError(""); setFilters((current) => ({ ...current, to: event.target.value })); }} /></label>
        </div>
        <div className="mt-4">
          <label className="w-full space-y-1.5 sm:max-w-xs"><span className="text-xs font-medium">Group by</span><select value={filters.groupBy} onChange={(event) => setFilters((current) => ({ ...current, groupBy: event.target.value as DigestFilters["groupBy"] }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="none">No grouping</option><option value="day">Day</option><option value="week">Week</option></select></label>
        </div>
        </details>
        <div className="mt-4 flex flex-wrap gap-2"><Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button><Button type="submit" disabled={status === "loading"}>Apply filters</Button></div>
        {filterError && <p id="digest-date-error" role="alert" className="mt-3 text-sm text-destructive">{filterError}</p>}
      </form>

      <section aria-label="Personalized digest" aria-busy={status === "loading"} className="mt-7">
        {status === "loading" && <div role="status" className="py-6"><span className="sr-only">Loading your digest...</span><div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse"><div className="h-3 w-28 rounded bg-muted" /><div className="h-7 w-3/4 rounded bg-muted" /><div className="h-4 w-full rounded bg-muted" /><div className="h-4 w-2/3 rounded bg-muted" /></div></div>}
        {status === "error" && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-7 text-center"><p className="text-sm">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}>Try again</Button></div>}
        {status === "ready" && !moreError && sections.every((section) => section.entries.length === 0) && <div className="rounded-md border border-border px-4 py-9 text-center"><h2 className="font-editorial text-lg">{nextCursor ? "No digest items on this page" : "No digest items found"}</h2><p className="mt-2 text-sm text-muted-foreground">{nextCursor ? "More results may be available." : "There are no digest items for these filters. No schedule or generation status is inferred."}</p></div>}
        {status === "ready" && sections.some((section) => section.entries.length > 0) && <div className="space-y-8">
          {sections.filter((section) => section.entries.length > 0).map((section) => <section key={section.id} aria-label={section.label ?? "Digest stories"}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
              <h2 className="font-editorial text-lg tracking-tight">{section.label ?? "Stories"}</h2>
              <p className="text-sm text-muted-foreground">{section.entries.length} {section.entries.length === 1 ? "story" : "stories"}</p>
            </div>
            <ul className="divide-y divide-border">{section.entries.map((entry) => <li key={entry.story.id}><DigestCard entry={entry} onToggleSave={(item) => void toggleSave(item)} onListen={playAudio} busy={savingIds.has(entry.story.id)} saveError={saveErrors[entry.story.id] ?? ""} /></li>)}</ul>
          </section>)}
        </div>}
        {status === "ready" && moreError && <p role="alert" className="mt-4 text-sm text-destructive">{moreError}</p>}
        {status === "ready" && nextCursor && urlPage.page < MAX_URL_PAGE && <div className="mt-5 text-center"><Button type="button" variant="outline" onClick={loadNextPage} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more..." : moreError ? "Retry loading digest items" : "Load more digest items"}</Button></div>}
      </section>
    </div>
  );
}
