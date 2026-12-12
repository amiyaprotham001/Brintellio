"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bell, Bookmark, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { HistoryBackButton } from "@/components/shell/history-back-button";
import { formatDiscoverDate, isRecord, optionalText, parseDiscoverStory, type DiscoverStory } from "@/lib/discover/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";
import { calendarDateRangeError } from "@/lib/research/schemas";
import { RelatedStoryGroup, sourceDirectoryHref, StoryDates } from "@/components/discover/story-provenance";

type Topic = {
  id: string;
  name: string;
  description: string | null;
  followed: boolean;
  monitoring: { status: string | null; frequency: string | null; nextCheckAt: string | null } | null;
};

type RelatedTopic = { id: string; name: string; description: string | null };
type TopicResponse = { topic: Topic; stories: DiscoverStory[]; relatedTopics: RelatedTopic[]; nextCursor: string | null };

function parseTopicResponse(value: unknown): TopicResponse | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.topic) || !Array.isArray(value.data.stories) || !Array.isArray(value.data.relatedTopics) || !isRecord(value.page)) return null;
  const topicValue = value.data.topic;
  if (typeof topicValue.id !== "string" || typeof topicValue.name !== "string" || typeof topicValue.followed !== "boolean") return null;
  const stories = value.data.stories.map(parseDiscoverStory);
  if (stories.some((story) => story === null)) return null;
  const relatedTopics = value.data.relatedTopics.filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.id === "string" && typeof item.name === "string").map((item) => ({
    id: item.id as string,
    name: item.name as string,
    description: optionalText(item.description),
  }));
  const nextCursor = value.page.nextCursor;
  if (nextCursor !== null && typeof nextCursor !== "string") return null;
  const monitor = isRecord(topicValue.monitoring) ? topicValue.monitoring : null;

  return {
    topic: {
      id: topicValue.id,
      name: topicValue.name,
      description: optionalText(topicValue.description),
      followed: topicValue.followed,
      monitoring: monitor ? {
        status: optionalText(monitor.status),
        frequency: optionalText(monitor.frequency),
        nextCheckAt: typeof monitor.nextCheckAt === "string" && Number.isFinite(Date.parse(monitor.nextCheckAt)) ? monitor.nextCheckAt : null,
      } : null,
    },
    stories: stories as DiscoverStory[],
    relatedTopics,
    nextCursor: nextCursor as string | null,
  };
}

function feedError(error: unknown) {
  const message = error instanceof Error ? error.message : "request";
  if (message === "unavailable") return "Topic details are not connected yet.";
  if (message === "session") return "Your session could not be verified. Sign in again to view this topic.";
  if (message === "permission") return "Your account is not permitted to access this topic.";
  if (message === "response") return "Topic details could not be read. Try refreshing.";
  return "Topic details could not be loaded. Try again.";
}

function topicUrl(id: string, query: string, source: string, from: string, to: string, sort: string, cursor: string | null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (source.trim()) params.set("source", source.trim());
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  params.set("sort", sort);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/topics/${encodeURIComponent(id)}?${params.toString()}`;
}

function TopicStory({ story, saving, onSave }: { story: DiscoverStory; saving: boolean; onSave: (story: DiscoverStory) => void }) {
  const saveButton = <Button type="button" variant="outline" size="sm" aria-label={saving ? `${story.savedItemId ? "Removing" : "Saving"} ${story.title}` : story.savedItemId ? `Remove ${story.title} from saved items` : `Save ${story.title}`} onClick={story.savedItemId ? undefined : () => onSave(story)} disabled={saving}>
    {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bookmark aria-hidden="true" className={story.savedItemId ? "fill-current" : undefined} />}
    {saving ? story.savedItemId ? "Removing..." : "Saving..." : story.savedItemId ? "Saved" : "Save"}
  </Button>;
  return (
    <article className="border-b border-border py-4 last:border-b-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h3 className="font-editorial text-lg leading-snug tracking-tight sm:text-xl">
            <Link href={`/app/articles/${encodeURIComponent(story.id)}`} className="underline decoration-transparent underline-offset-4 hover:decoration-current">{story.title}</Link>
          </h3>
          <p className="mt-1 text-sm font-medium text-muted-foreground">{story.sourceName ? <Link href={sourceDirectoryHref(story.sourceName, story.sourceId)} className="underline decoration-border underline-offset-2">{story.sourceName}</Link> : "Source not provided"}</p>
          <div className="mt-2 text-muted-foreground"><StoryDates publishedAt={story.publishedAt} retrievedAt={story.retrievedAt} /></div>
          <p className="mt-1 text-sm text-muted-foreground">Freshness: {story.freshnessLabel ?? "not provided"}</p>
          {story.sourceUrl ? <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline decoration-border underline-offset-2">Visit source website</a> : <p className="mt-2 text-sm text-muted-foreground">Source website URL not provided</p>}
          {story.excerpt && <p className="mt-2 max-w-reading text-sm leading-relaxed text-muted-foreground">{story.excerpt}</p>}
          {story.articleUrl ? <a href={story.articleUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline decoration-border underline-offset-2">Read original</a> : <p className="mt-2 text-sm text-muted-foreground">Original story URL not provided</p>}
        </div>
        {story.savedItemId ? <ConfirmationDialog trigger={saveButton} title="Remove saved story?" description="This removes the story from your private library. The source article is not deleted." confirmLabel="Remove saved story" onConfirm={() => onSave(story)} /> : saveButton}
      </div>
      <RelatedStoryGroup stories={story.relatedStories} />
    </article>
  );
}

export function TopicDetails({ topicId }: { topicId: string }) {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  const urlDateError = calendarDateRangeError(rawFrom, rawTo);
  const urlFilters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    source: (searchParams.get("source") ?? "").slice(0, 120),
    from: urlDateError ? "" : rawFrom,
    to: urlDateError ? "" : rawTo,
    sort: searchParams.get("sort") === "relevance" ? "relevance" : "recent",
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [stories, setStories] = useState<DiscoverStory[]>([]);
  const [relatedTopics, setRelatedTopics] = useState<RelatedTopic[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("recent");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [dateError, setDateError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState("");
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const savingIdsRef = useRef(new Set<string>());
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const hasLoadedStories = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const filters = JSON.parse(urlFilterKey) as typeof urlFilters;
    setQuery(filters.query);
    setSource(filters.source);
    setFrom(filters.from);
    setTo(filters.to);
    setSort(filters.sort);
    setDateError(urlDateError?.message ?? "");
  }, [ready, urlFilterKey, urlDateError?.message]);

  useEffect(() => {
    if (!ready) return;
    const filters = JSON.parse(urlFilterKey) as typeof urlFilters;
    const controller = new AbortController();
    const continuing = urlPage.page > 1 && hasLoadedStories.current;
    if (!continuing) {
      setStatus("loading");
      setStories([]);
    }
    setError("");
    setMoreError("");
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const response = await fetch(topicUrl(topicId, filters.query, filters.source, filters.from, filters.to, filters.sort, cursor), { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      const result = parseTopicResponse(await response.json());
      if (!result) throw new Error("response");
      return result;
    }, (current, incoming) => ({ ...incoming, stories: [...current.stories, ...incoming.stories] }))
      .then(({ result, loadedPages }) => {
        setTopic(result.topic);
        setStories(result.stories);
        hasLoadedStories.current = true;
        setRelatedTopics(result.relatedTopics);
        setNextCursor(result.nextCursor);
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
          setMoreError(`The next page could not be loaded. ${feedError(cause)}`);
          setStatus("ready");
        } else {
          setError(feedError(cause));
          setStatus("error");
        }
      });
    return () => controller.abort();
  }, [topicId, ready, urlFilterKey, search, urlPage.page, refreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dateValidation = calendarDateRangeError(from, to);
    if (dateValidation) {
      setDateError(dateValidation.message);
      return;
    }
    setDateError("");
    const params = new URLSearchParams(search);
    for (const key of ["q", "source", "from", "to", "sort"]) params.delete(key);
    if (query.trim()) params.set("q", query.trim());
    if (source.trim()) params.set("source", source.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (sort !== "recent") params.set("sort", sort);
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
    setDateError("");
    setQuery("");
    setSource("");
    setFrom("");
    setTo("");
    setSort("recent");
    const params = new URLSearchParams(search);
    for (const key of ["q", "source", "from", "to", "sort"]) params.delete(key);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  async function toggleSaved(story: DiscoverStory) {
    if (savingIdsRef.current.has(story.id)) return;
    savingIdsRef.current.add(story.id);
    setSavingIds((current) => new Set(current).add(story.id));
    setSaveErrors((current) => ({ ...current, [story.id]: "" }));
    try {
      if (story.savedItemId) {
        const response = await fetch(`/api/v1/library/saved-items/${encodeURIComponent(story.savedItemId)}`, { method: "DELETE", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        setStories((current) => current.map((item) => item.id === story.id ? { ...item, savedItemId: null } : item));
      } else {
        const response = await fetch("/api/v1/library/saved-items", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ resourceType: "article", resourceId: story.id }),
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : "request");
        const payload: unknown = await response.json();
        const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
        if (!data || typeof data.id !== "string") throw new Error("response");
        setStories((current) => current.map((item) => item.id === story.id ? { ...item, savedItemId: data.id as string } : item));
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setSaveErrors((current) => ({ ...current, [story.id]: reason === "unavailable" ? "Saving stories is not connected yet. No changes were made." : reason === "session" ? "Your session could not be verified. Sign in again to save stories." : reason === "response" ? "The save service returned an unreadable response. No changes were made." : "This story could not be saved. No changes were made." }));
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(story.id);
        return next;
      });
      savingIdsRef.current.delete(story.id);
    }
  }

  async function toggleFollow() {
    if (!topic || followBusy) return;
    setFollowBusy(true);
    setFollowError("");
    try {
      const response = await fetch(`/api/v1/topics/${encodeURIComponent(topic.id)}/follow`, {
        method: topic.followed ? "DELETE" : "POST",
        headers: { Accept: "application/json", ...(topic.followed ? {} : { "Content-Type": "application/json" }) },
        ...(!topic.followed ? { body: "{}" } : {}),
      });
      if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
      if (topic.followed) {
        setTopic((current) => current ? { ...current, followed: false } : current);
      } else {
        const payload: unknown = await response.json();
        const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
        if (!data || data.followed !== true) throw new Error("response");
        setTopic((current) => current ? { ...current, followed: true } : current);
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setFollowError(reason === "unavailable" ? "Topic following is not connected yet. No changes were made." : reason === "session" ? "Your session could not be verified. Sign in again." : "The topic could not be updated. No changes were made.");
    } finally {
      setFollowBusy(false);
    }
  }

  return (
    <div className="page-container py-8 sm:py-10 lg:py-12">
      <div className="mb-5"><HistoryBackButton /></div>
      <PageHeader eyebrow="Discover · Topic" title={topic?.name ?? "Topic details"} description={topic?.description ?? (status === "ready" ? "Description not provided." : "Topic information from your authorized feed.")} actions={(
        <div className="flex gap-2">
          {topic && <Button type="button" variant={topic.followed ? "outline" : "default"} onClick={() => void toggleFollow()} disabled={followBusy}>{followBusy && <LoaderCircle aria-hidden="true" className="animate-spin" />}{topic.followed ? "Unfollow topic" : "Follow topic"}</Button>}
          <Button type="button" variant="outline" onClick={() => setRefreshKey((key) => key + 1)} disabled={status === "loading"}><RefreshCw aria-hidden="true" /> Refresh</Button>
        </div>
      )} />

      {followError && <p role="alert" className="mt-4 text-sm text-destructive">{followError}</p>}
      {status === "loading" && <p role="status" className="mt-7 rounded-md border border-border px-4 py-8 text-center text-sm text-muted-foreground">Loading topic details...</p>}
      {status === "error" && <div role="alert" className="mt-7 rounded-md border border-destructive/30 px-4 py-7 text-center"><p className="text-sm">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}>Try again</Button></div>}

      {status === "ready" && topic && (
        <div className="mt-7 grid gap-9 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,0.7fr)] lg:gap-12">
          <section aria-labelledby="latest-topic-stories">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3"><h2 id="latest-topic-stories" className="font-editorial text-xl tracking-tight">Latest related stories</h2><p className="text-xs text-muted-foreground">Publisher dates are not replaced with retrieval dates.</p></div>
            <form onSubmit={applyFilters} className="mb-5 grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Topic story filters">
              <label className="space-y-1.5 sm:col-span-2"><span className="text-xs font-medium">Search stories</span><Input value={query} onChange={(event) => setQuery(event.target.value)} maxLength={200} placeholder="Search this topic" /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium">Source</span><Input value={source} onChange={(event) => setSource(event.target.value)} maxLength={120} placeholder="Any source" /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium">From</span><Input type="date" value={from} aria-invalid={Boolean(dateError) || undefined} aria-describedby={dateError ? "topic-date-error" : undefined} onChange={(event) => { setDateError(""); setFrom(event.target.value); }} /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium">To</span><Input type="date" value={to} aria-invalid={Boolean(dateError) || undefined} aria-describedby={dateError ? "topic-date-error" : undefined} onChange={(event) => { setDateError(""); setTo(event.target.value); }} /></label>
              <label className="space-y-1.5"><span className="text-xs font-medium">Sort stories</span><select value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="recent">Recently published</option><option value="relevance">Relevance</option></select></label>
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-3"><Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button><Button type="submit">Apply filters</Button></div>
              {dateError && <p id="topic-date-error" className="text-sm text-destructive sm:col-span-2 xl:col-span-4" role="alert">{dateError}</p>}
            </form>
            {stories.length === 0 ? <p className="rounded-md border border-border px-4 py-8 text-center text-sm text-muted-foreground">No related stories match these filters.</p> : <div className="divide-y divide-border">{stories.map((story) => <div key={story.id}><TopicStory story={story} saving={savingIds.has(story.id)} onSave={(item) => void toggleSaved(item)} />{saveErrors[story.id] && <p role="alert" className="pb-3 text-sm text-destructive">{saveErrors[story.id]}</p>}</div>)}</div>}
            {moreError && <p role="alert" className="mt-3 text-sm text-destructive">{moreError}</p>}
            {nextCursor && urlPage.page < MAX_URL_PAGE && <div className="mt-5 text-center"><Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more..." : moreError ? "Retry loading stories" : "Load more stories"}</Button></div>}
          </section>

          <aside className="space-y-8">
            <section aria-labelledby="related-topics-heading">
              <h2 id="related-topics-heading" className="mb-3 font-editorial text-lg tracking-tight">Related topics</h2>
              {relatedTopics.length ? <ul className="divide-y divide-border">{relatedTopics.map((item) => <li key={item.id} className="py-3 first:pt-0"><Link href={`/app/topics/${encodeURIComponent(item.id)}`} className="font-medium underline decoration-border underline-offset-4">{item.name}</Link>{item.description && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.description}</p>}</li>)}</ul> : <p className="text-sm text-muted-foreground">No related topics are available.</p>}
            </section>
            <section aria-labelledby="topic-monitoring-heading" className="rounded-lg border border-border p-4">
              <h2 id="topic-monitoring-heading" className="flex items-center gap-2 font-editorial text-lg tracking-tight"><Bell aria-hidden="true" className="size-4 text-primary" /> Topic monitoring</h2>
              {topic.monitoring ? <dl className="mt-3 space-y-2 text-sm"><div><dt className="inline text-muted-foreground">Status: </dt><dd className="inline">{topic.monitoring.status ?? "Not provided"}</dd></div><div><dt className="inline text-muted-foreground">Frequency: </dt><dd className="inline">{topic.monitoring.frequency ?? "Not provided"}</dd></div><div><dt className="inline text-muted-foreground">Next check: </dt><dd className="inline">{formatDiscoverDate(topic.monitoring.nextCheckAt) ?? "Not provided"}</dd></div></dl> : <p className="mt-2 text-sm text-muted-foreground">Monitoring information is not available for this topic.</p>}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
