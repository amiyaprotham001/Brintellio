"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bookmark, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import {
  isRecord,
  parseDiscoverStory,
  type DiscoverStory,
} from "@/lib/discover/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";
import { RelatedStoryGroup, sourceDirectoryHref, StoryDates } from "@/components/discover/story-provenance";
import { calendarDateRangeError } from "@/lib/research/schemas";

type FeedFilters = {
  query: string;
  topic: string;
  source: string;
  from: string;
  to: string;
  sort: "recent" | "relevance";
  relevance: number | null;
};

type RelevanceControl = { min: number; max: number; value: number };
type FeedResponse = { stories: DiscoverStory[]; nextCursor: string | null; relevanceControl: RelevanceControl | null };

const emptyFilters: FeedFilters = { query: "", topic: "", source: "", from: "", to: "", sort: "recent", relevance: null };

function parseRelevanceControl(value: unknown): RelevanceControl | null {
  if (!isRecord(value)) return null;
  const { min, max, value: current } = value;
  if (
    typeof min !== "number" || typeof max !== "number" || typeof current !== "number" ||
    !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(current) ||
    min >= max || current < min || current > max
  ) return null;
  return { min, max, value: current };
}

function parseFeedResponse(value: unknown): FeedResponse | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page)) return null;
  const stories = value.data.map(parseDiscoverStory);
  const nextCursor = value.page.nextCursor;
  if (stories.some((story) => story === null) || (nextCursor !== null && typeof nextCursor !== "string")) return null;
  const meta = isRecord(value.meta) ? value.meta : {};
  return {
    stories: stories as DiscoverStory[],
    nextCursor: nextCursor as string | null,
    relevanceControl: parseRelevanceControl(meta.relevanceControl),
  };
}

function buildFeedUrl(filters: FeedFilters, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.topic.trim()) params.set("topic", filters.topic.trim());
  if (filters.source.trim()) params.set("source", filters.source.trim());
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  params.set("sort", filters.sort);
  if (filters.relevance !== null) params.set("relevance", String(filters.relevance));
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/discover?${params.toString()}`;
}

async function getFeed(filters: FeedFilters, cursor: string | null, signal: AbortSignal): Promise<FeedResponse> {
  const response = await fetch(buildFeedUrl(filters, cursor), {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    if (response.status === 404) throw new Error("unavailable");
    if (response.status === 401) throw new Error("session");
    if (response.status === 403) throw new Error("permission");
    if (response.status === 429) throw new Error("rate-limit");
    throw new Error("request");
  }
  const result = parseFeedResponse(await response.json());
  if (!result) throw new Error("response");
  return result;
}

function getFeedError(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "Discover is not connected yet. No stories were returned.";
  if (reason === "session") return "Your session could not be verified. Sign in again to view Discover.";
  if (reason === "permission") return "Your account is not permitted to access Discover.";
  if (reason === "rate-limit") return "Discover is temporarily rate-limited. Try again shortly.";
  if (reason === "response") return "Discover returned an unreadable response. Try refreshing the feed.";
  return "The feed could not be loaded. Try again.";
}

function StoryCard({ story, onSave, saving }: { story: DiscoverStory; onSave: (story: DiscoverStory) => void; saving: boolean }) {
  const title = <Link href={`/app/articles/${encodeURIComponent(story.id)}`} className="min-w-0 max-w-full break-words rounded-sm underline decoration-transparent underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">{story.title}</Link>;
  const saveButton = <Button type="button" variant="outline" size="sm" aria-label={saving ? `${story.savedItemId ? "Removing" : "Saving"} ${story.title}` : story.savedItemId ? `Remove ${story.title} from saved items` : `Save ${story.title}`} onClick={story.savedItemId ? undefined : () => onSave(story)} disabled={saving}>
    {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bookmark aria-hidden="true" className={story.savedItemId ? "fill-current" : undefined} />}
    {saving ? "Saving..." : story.savedItemId ? "Saved" : "Save"}
  </Button>;

  return (
    <article className="rounded-lg border border-border bg-card px-4 py-4 text-card-foreground sm:px-5 sm:py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
           <p className="min-w-0 break-words text-sm font-medium text-muted-foreground [overflow-wrap:anywhere]">{story.sourceName ? <Link href={sourceDirectoryHref(story.sourceName, story.sourceId)} className="min-w-0 max-w-full break-words underline decoration-border underline-offset-2 hover:decoration-foreground [overflow-wrap:anywhere]">{story.sourceName}</Link> : "Source not provided"}</p>
          <h2 className="mt-2 font-editorial text-xl leading-snug tracking-tight sm:text-2xl">{title}</h2>
          <div className="mt-2 text-muted-foreground"><StoryDates publishedAt={story.publishedAt} retrievedAt={story.retrievedAt} /></div>
          {story.sourceUrl ? <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline decoration-border underline-offset-2">Visit source website</a> : <p className="mt-2 text-sm text-muted-foreground">Source website URL not provided</p>}
          {story.articleUrl ? <a href={story.articleUrl} target="_blank" rel="noreferrer" className="ml-4 mt-2 inline-block text-sm underline decoration-border underline-offset-2">Read original</a> : <p className="mt-2 text-sm text-muted-foreground">Original story URL not provided</p>}
          <p className="mt-2 text-sm text-muted-foreground">Freshness: {story.freshnessLabel ?? "not provided"}</p>
          {story.topicId && story.topicName && <p className="mt-2 text-sm text-muted-foreground">Topic: <Link href={`/app/topics/${encodeURIComponent(story.topicId)}`} className="underline decoration-border underline-offset-2">{story.topicName}</Link></p>}
        </div>
        {story.savedItemId ? <ConfirmationDialog trigger={saveButton} title="Remove saved story?" description="This removes the story from your private library. The source article is not deleted." confirmLabel="Remove saved story" onConfirm={() => onSave(story)} /> : saveButton}
      </div>
       {story.excerpt && <p className="mt-3 max-w-reading break-words text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{story.excerpt}</p>}
      <RelatedStoryGroup stories={story.relatedStories} />
    </article>
  );
}

export function DiscoverFeed() {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const rawRelevance = searchParams.get("relevance");
  const parsedRelevance = rawRelevance === null ? null : Number(rawRelevance);
  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  const urlDateError = calendarDateRangeError(rawFrom, rawTo);
  const urlFilters: FeedFilters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    topic: (searchParams.get("topic") ?? "").slice(0, 100),
    source: (searchParams.get("source") ?? "").slice(0, 120),
    from: urlDateError ? "" : rawFrom,
    to: urlDateError ? "" : rawTo,
    sort: searchParams.get("sort") === "relevance" ? "relevance" : "recent",
    relevance: parsedRelevance !== null && Number.isFinite(parsedRelevance) ? parsedRelevance : null,
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [filters, setFilters] = useState<FeedFilters>(emptyFilters);
  const [stories, setStories] = useState<DiscoverStory[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [dateError, setDateError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [relevanceControl, setRelevanceControl] = useState<RelevanceControl | null>(null);
  const hasLoadedStories = useRef(false);
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const savingIdsRef = useRef(new Set<string>());
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [actionNotice, setActionNotice] = useState("");
  useEffect(() => {
    if (ready) {
      setFilters(JSON.parse(urlFilterKey) as FeedFilters);
      setDateError(urlDateError?.message ?? "");
    }
  }, [ready, urlFilterKey, urlDateError?.message]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as FeedFilters;
    const controller = new AbortController();
    const continuing = urlPage.page > 1 && hasLoadedStories.current;
    if (!continuing) {
      setStories([]);
      setNextCursor(null);
      setStatus("loading");
    }
    setMoreError("");
    setError("");

    void fetchCursorPages(urlPage.page, (cursor) => getFeed(activeFilters, cursor, controller.signal), (current, incoming) => ({
      stories: [...current.stories, ...incoming.stories],
      nextCursor: incoming.nextCursor,
      relevanceControl: incoming.relevanceControl ?? current.relevanceControl,
    }))
      .then(({ result, loadedPages }) => {
        setStories(result.stories);
        hasLoadedStories.current = true;
        setNextCursor(result.nextCursor);
        setRelevanceControl(result.relevanceControl);
        const relevance = result.relevanceControl;
        if (relevance) {
          setFilters((current) => ({ ...current, relevance: current.relevance ?? relevance.value }));
        }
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
          setMoreError(`The next page could not be loaded. ${getFeedError(cause)}`);
          setStatus("ready");
        } else {
          setRelevanceControl(null);
          setError(getFeedError(cause));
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

  async function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dateValidation = calendarDateRangeError(filters.from, filters.to);
    if (dateValidation) {
      setDateError(dateValidation.message);
      return;
    }
    setDateError("");
    const params = new URLSearchParams(search);
    for (const key of ["q", "topic", "source", "from", "to", "sort", "relevance"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.topic.trim()) params.set("topic", filters.topic.trim());
    if (filters.source.trim()) params.set("source", filters.source.trim());
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.sort !== "recent") params.set("sort", filters.sort);
    if (filters.relevance !== null) params.set("relevance", String(filters.relevance));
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

  async function toggleSaved(story: DiscoverStory) {
    if (savingIdsRef.current.has(story.id)) return;
    savingIdsRef.current.add(story.id);
    setSavingIds((current) => new Set(current).add(story.id));
    setSaveErrors((current) => ({ ...current, [story.id]: "" }));
    setActionNotice("");
    try {
      if (story.savedItemId) {
        const response = await fetch(`/api/v1/library/saved-items/${encodeURIComponent(story.savedItemId)}`, {
          method: "DELETE",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        setStories((current) => current.map((item) => item.id === story.id ? { ...item, savedItemId: null } : item));
        setActionNotice("Story removed from saved items.");
      } else {
        const response = await fetch("/api/v1/library/saved-items", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ resourceType: "article", resourceId: story.id }),
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        const payload: unknown = await response.json();
        const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
        if (!data || typeof data.id !== "string") throw new Error("response");
        setStories((current) => current.map((item) => item.id === story.id ? { ...item, savedItemId: data.id as string } : item));
        setActionNotice("Story saved.");
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      const action = story.savedItemId ? "removed from saved items" : "saved";
      setSaveErrors((current) => ({
        ...current,
        [story.id]: reason === "unavailable"
          ? "Updating saved stories is not connected yet. No changes were made."
          : reason === "session"
            ? "Your session could not be verified. Sign in again to save stories."
            : reason === "response"
              ? "The save service returned an unreadable response. No changes were made."
              : `This story could not be ${action}. No changes were made.`,
      }));
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(story.id);
        return next;
      });
      savingIdsRef.current.delete(story.id);
    }
  }

  function clearFilters() {
    setDateError("");
    setFilters({ ...emptyFilters, relevance: relevanceControl?.value ?? null });
    const params = new URLSearchParams(search);
    for (const key of ["q", "topic", "source", "from", "to", "sort", "relevance"]) params.delete(key);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  return (
    <div className="page-container py-8 sm:py-10 lg:py-12">
      <PageHeader eyebrow="Intelligence" title="Discover" description="Explore information from attributed sources, with publication and retrieval dates kept distinct." actions={(
        <Button type="button" variant="outline" onClick={() => setRefreshKey((key) => key + 1)} disabled={status === "loading"}>
          {status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />}
          Refresh feed
        </Button>
      )} />

      <form onSubmit={applyFilters} className="mt-7 rounded-lg border border-border bg-card p-4 sm:p-5" aria-label="Discover filters">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <label className="space-y-1.5 sm:col-span-2 xl:col-span-2">
            <span className="text-xs font-medium">Search stories</span>
            <span className="relative block">
              <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" value={filters.query} maxLength={200} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Search titles and excerpts" className="pl-9" />
            </span>
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium">Topic</span>
            <Input name="topic" value={filters.topic} maxLength={100} onChange={(event) => setFilters((current) => ({ ...current, topic: event.target.value }))} placeholder="Any topic" />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium">Source</span>
            <Input name="source" value={filters.source} maxLength={120} onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))} placeholder="Any source" />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium">From</span>
              <Input name="from" type="date" value={filters.from} aria-invalid={Boolean(dateError) || undefined} aria-describedby={dateError ? "discover-date-error" : undefined} onChange={(event) => { setDateError(""); setFilters((current) => ({ ...current, from: event.target.value })); }} />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-medium">To</span>
              <Input name="to" type="date" value={filters.to} aria-invalid={Boolean(dateError) || undefined} aria-describedby={dateError ? "discover-date-error" : undefined} onChange={(event) => { setDateError(""); setFilters((current) => ({ ...current, to: event.target.value })); }} />
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-4 border-t border-border pt-4 sm:flex-row sm:items-end sm:justify-between">
          <label className="w-full space-y-1.5 sm:max-w-xs">
            <span className="text-xs font-medium">Sort stories</span>
            <select
              name="sort"
              value={filters.sort}
              onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value as FeedFilters["sort"] }))}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="recent">Recently published</option>
              <option value="relevance">Relevance</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>
            <Button type="submit" disabled={status === "loading"}><Search aria-hidden="true" /> Apply filters</Button>
          </div>
        </div>
        {relevanceControl && (
          <label className="mt-4 block max-w-lg space-y-2 border-t border-border pt-4">
            <span className="flex justify-between gap-3 text-xs font-medium"><span>Minimum relevance</span><span>{filters.relevance ?? relevanceControl.value}</span></span>
            <input
              aria-label="Minimum relevance"
              type="range"
              min={relevanceControl.min}
              max={relevanceControl.max}
              value={filters.relevance ?? relevanceControl.value}
              onChange={(event) => setFilters((current) => ({ ...current, relevance: Number(event.target.value) }))}
              className="w-full accent-primary"
            />
            <span className="text-xs text-muted-foreground">Relevance tuning is provided by the feed service.</span>
          </label>
        )}
        {dateError && <p id="discover-date-error" className="mt-3 text-sm text-destructive" role="alert">{dateError}</p>}
      </form>

      <section aria-label="Discover stories" aria-busy={status === "loading"} className="mt-7">
        {status === "loading" && <p role="status" className="rounded-md border border-border px-4 py-8 text-center text-sm text-muted-foreground">Loading Discover stories...</p>}
        {status === "error" && (
          <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-7 text-center">
            <p className="text-sm">{error}</p>
            <Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}>Try again</Button>
          </div>
        )}
        {status === "ready" && stories.length === 0 && (
          <div className="rounded-md border border-border px-4 py-9 text-center">
            <h2 className="font-editorial text-lg">No stories found</h2>
            <p className="mt-2 text-sm text-muted-foreground">There are no stories matching these filters. Try changing your search or date range.</p>
            <Button type="button" variant="outline" className="mt-4" onClick={clearFilters}>Clear filters</Button>
          </div>
        )}
        {status === "ready" && stories.length > 0 && (
          <>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Information feed</h2>
              <p className="text-xs text-muted-foreground">Publication dates are publisher-provided; “Found” dates are retrieval times.</p>
            </div>
            <div className="space-y-3">
              {stories.map((story) => (
                <div key={story.id}>
                  <StoryCard story={story} onSave={(item) => void toggleSaved(item)} saving={savingIds.has(story.id)} />
                  {savingIds.has(story.id) && <p className="mt-1 text-xs text-muted-foreground" role="status">Updating saved items...</p>}
                  {saveErrors[story.id] && <p className="mt-1 text-sm text-destructive" role="alert">{saveErrors[story.id]}</p>}
                </div>
              ))}
            </div>
            <div className="mt-5 text-center">
              {moreError && <p role="alert" className="mb-3 text-sm text-destructive">{moreError}</p>}
              {nextCursor && urlPage.page < MAX_URL_PAGE && <Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>
                {loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                {loadingMore ? "Loading more..." : moreError ? "Retry loading stories" : "Load more stories"}
              </Button>}
            </div>
            {actionNotice && <p className="sr-only" role="status">{actionNotice}</p>}
          </>
        )}
      </section>
    </div>
  );
}
