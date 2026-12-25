"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AudioLines, BookOpen, Headphones, LoaderCircle, ListMusic, Pause, Play, Plus, Search } from "lucide-react";
import { useAudioPlayerActions, useAudioPlayerState, type AudioItem } from "@/components/audio";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import { audioLibraryUrl, parseAudioLibrary, type AudioAsset, type AudioLibrary } from "@/lib/audio/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";

type LoadStatus = "loading" | "ready" | "error";

function audioError(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again to access your audio library.";
  if (status === 403 || status === 404) return "The authorized audio library service is unavailable.";
  return "Your audio library could not be loaded. Try again.";
}

function resourceHref(asset: AudioAsset) {
  const id = encodeURIComponent(asset.resource.id);
  if (asset.resource.type === "article") return `/app/articles/${id}`;
  if (asset.resource.type === "document") return `/app/documents/${id}`;
  if (asset.resource.type === "topic") return `/app/topics/${id}`;
  if (asset.resource.type === "generated") return "/app/listen";
  return `/app/research?taskId=${id}`;
}

function formatTime(seconds: number | null) {
  if (seconds === null || !Number.isFinite(seconds)) return "Duration unavailable";
  const total = Math.floor(Math.max(0, seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remaining}` : `${minutes}:${remaining}`;
}

function toAudioItem(asset: AudioAsset, resume = false): AudioItem {
  return {
    id: asset.id,
    url: asset.url,
    title: asset.title,
    subtitle: `${asset.resource.type} · ${asset.resource.title}`,
    resourceType: asset.resource.type,
    resourceId: asset.resource.id,
    durationSeconds: asset.durationSeconds,
    resumePositionSeconds: resume ? asset.positionSeconds : 0,
    transcript: asset.transcript,
    playbackRates: asset.playbackRates,
    queueSupported: asset.queueSupported,
  };
}

function AudioCard({ asset, mode, queueSupported }: { asset: AudioAsset; mode: "library" | "recent" | "continue"; queueSupported: boolean }) {
  const { item, isPlaying, isBuffering, unavailable, queue } = useAudioPlayerState();
  const { load, play, pause, enqueue } = useAudioPlayerActions();
  const active = item?.id === asset.id;
  const queued = queue.some((queuedItem) => queuedItem.id === asset.id);
  const resume = mode === "continue";
  function playAsset() {
    if (active && !unavailable) {
      if (isPlaying || isBuffering) pause();
      else void play();
      return;
    }
    load(toAudioItem(asset, resume));
    void play();
  }

  const playLabel = active ? unavailable ? "Retry" : isPlaying ? "Pause" : isBuffering ? "Cancel loading" : "Resume" : resume ? "Continue" : "Play";

  return <li className={`rounded-xl border bg-card p-4 shadow-soft transition-[border-color,box-shadow,transform] duration-normal ease-brand hover:-translate-y-px hover:border-primary/30 hover:shadow-popover motion-reduce:transform-none motion-reduce:transition-none sm:p-5 ${active ? "border-primary/40 ring-1 ring-primary/10" : "border-border"}`}>
    <article className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-2"><span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">{asset.resource.type}</span>{active && <span role="status" className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{isBuffering && <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />}{unavailable ? "Unavailable" : isBuffering ? "Loading" : isPlaying ? "Now playing" : "In player"}</span>}{mode === "continue" && !active && <span className="text-xs text-primary">Continue · {formatTime(asset.positionSeconds)}</span>}{mode === "recent" && asset.lastPlayedAt && <span className="text-xs text-muted-foreground">Played {formatDiscoverDate(asset.lastPlayedAt)}</span>}</div>
        <h3 className="break-words font-editorial text-lg leading-snug tracking-tight"><Link href={resourceHref(asset)} className="underline decoration-border underline-offset-4 hover:text-primary">{asset.title}</Link></h3>
        <p className="mt-1 break-words text-sm text-muted-foreground">{asset.resource.title}{asset.resource.title !== asset.title ? ` · ${asset.resource.type}` : ""}</p>
        <p className="mt-2 text-xs tabular-nums text-muted-foreground">{formatTime(asset.durationSeconds)}</p>
        {asset.transcript && <details data-motion="disclosure" className="mt-3 text-xs"><summary className="cursor-pointer font-medium underline decoration-border underline-offset-2">Read transcript</summary><p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted/30 p-3 leading-relaxed">{asset.transcript}</p></details>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
        <Button type="button" size="sm" onClick={playAsset} aria-label={`${playLabel} ${asset.title}`}>{active && isPlaying ? <Pause aria-hidden="true" /> : isBuffering && active ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <Play aria-hidden="true" />}{playLabel}</Button>
        {mode === "continue" && <Button type="button" size="sm" variant="outline" aria-label={`Play from start: ${asset.title}`} onClick={() => { load(toAudioItem(asset)); void play(); }}>Play from start</Button>}
        {queueSupported && asset.queueSupported && mode === "library" && <Button type="button" size="sm" variant="outline" aria-label={`${queued ? "Queued" : "Add to queue"}: ${asset.title}`} onClick={() => enqueue(toAudioItem(asset))} disabled={queued || active}>{queued ? "Queued" : <><Plus aria-hidden="true" />Add to queue</>}</Button>}
      </div>
    </article>
  </li>;
}

export function ListenLibrary() {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const urlQuery = (searchParams.get("q") ?? "").slice(0, 200);
  const urlFilterKey = JSON.stringify({ query: urlQuery });
  const urlPage = parseUrlPage(search);
  const [library, setLibrary] = useState<AudioLibrary | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [error, setError] = useState("");
  const libraryRef = useRef<AudioLibrary | null>(null);
  const libraryFilterRef = useRef<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const { queue, progressSaveVersion, progressPending } = useAudioPlayerState();
  const progressSaveVersionRef = useRef(progressSaveVersion);
  progressSaveVersionRef.current = progressSaveVersion;
  const [librarySaveVersion, setLibrarySaveVersion] = useState<number | null>(null);
  const { clearQueue } = useAudioPlayerActions();

  useEffect(() => {
    if (ready) setQuery(urlQuery);
  }, [ready, urlQuery]);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const requestSaveVersion = progressSaveVersionRef.current;
    const loadingAdditionalPages = urlPage.page > 1 && libraryRef.current !== null && libraryFilterRef.current === urlFilterKey;
    if (!loadingAdditionalPages) {
      setStatus("loading");
      setError("");
      setLibrary(null);
      libraryRef.current = null;
      libraryFilterRef.current = null;
    }
    const activeQuery = JSON.parse(urlFilterKey).query as string;
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const response = await fetch(audioLibraryUrl(activeQuery, cursor), { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(audioError(response.status));
      const result = parseAudioLibrary(await response.json());
      if (!result) throw new Error("The audio service returned invalid or unavailable audio metadata.");
      return result;
    }, (current, incoming) => ({ ...incoming, items: [...current.items, ...incoming.items], recentlyPlayed: current.recentlyPlayed, continueListening: current.continueListening }))
      .then(({ result, loadedPages }) => {
        libraryRef.current = result;
        libraryFilterRef.current = urlFilterKey;
        setLibrary(result);
        setLibrarySaveVersion(requestSaveVersion);
        setCursor(result.nextCursor);
        setStatus("ready");
        setLoadingMore(false);
        setMoreError("");
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        const message = cause instanceof Error ? cause.message : "Your audio library could not be loaded.";
        if (loadingAdditionalPages) {
          setMoreError(`The next page could not be loaded. ${message}`);
          setStatus("ready");
        } else {
          setError(message);
          setStatus("error");
        }
        setLoadingMore(false);
      });
    return () => controller.abort();
  }, [ready, urlFilterKey, search, urlPage.page, refreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(search);
    params.delete("q");
    if (query.trim()) params.set("q", query.trim());
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadMore() {
    if (moreError && urlPage.page > 1) {
      setLoadingMore(true);
      setMoreError("");
      setRefreshKey((value) => value + 1);
      return;
    }
    if (!cursor || !library || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    setMoreError("");
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  const availableCount = library?.items.length ?? 0;
  const resumePointsCurrent = !progressPending && librarySaveVersion === progressSaveVersion;

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Knowledge · Audio" title="Listen" description="Play private audio saved for your account. Playback progress and resume points are persisted. Speech generation and transcription are unavailable until an approved provider is configured." actions={<Button type="button" variant="outline" onClick={() => setRefreshKey((value) => value + 1)} disabled={status === "loading"}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <AudioLines aria-hidden="true" />}Refresh library</Button>} />

    <form onSubmit={applySearch} aria-label="Search audio library" className="mt-6 flex flex-col gap-2 rounded-lg border border-border bg-card p-3 sm:flex-row sm:p-4"><label htmlFor="listen-search" className="sr-only">Search audio library</label><span className="relative min-w-0 flex-1"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="listen-search" type="search" maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search audio and source titles" className="pl-9" /></span><Button type="submit" variant="outline" disabled={status === "loading"}><Search aria-hidden="true" />Search</Button></form>

    {status === "loading" && <p role="status" className="mt-5 rounded-lg border border-border px-4 py-10 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 motion-safe:animate-spin" />Loading authorized audio...</p>}
    {status === "error" && <div role="alert" className="mt-5 rounded-lg border border-border px-4 py-8 text-center"><p className="text-sm">{error}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/audio/library. No audio is invented or substituted.</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}>Retry audio library</Button></div>}

      {status === "ready" && library && <div className="mt-6 space-y-8">
      <section aria-labelledby="continue-listening-heading"><div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Pick up where you left off</p><h2 id="continue-listening-heading" className="mt-1 font-editorial text-xl tracking-tight">Continue listening</h2></div>{resumePointsCurrent && <span className="text-xs tabular-nums text-muted-foreground">{library.continueListening.length}</span>}</div>{!resumePointsCurrent ? <p role="status" className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{progressPending ? "Listening progress is being saved. Refresh the library after saving finishes to see current resume points." : "Listening progress changed. Refresh the library to see current resume points."}</p> : library.continueListening.length ? <ul className="space-y-3">{library.continueListening.map((asset) => <AudioCard key={asset.id} asset={asset} mode="continue" queueSupported={library.queueSupported} />)}</ul> : <div className="rounded-lg border border-border bg-card"><EmptyState icon={Headphones} title="Nothing to continue" description="Saved resume points from the audio service will appear here. No local playback state is presented as synced progress." /></div>}</section>

        <section aria-labelledby="audio-library-heading"><div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Available to play</p><h2 id="audio-library-heading" className="mt-1 font-editorial text-xl tracking-tight">Audio library</h2></div><div className="flex items-center gap-2"><span className="text-xs tabular-nums text-muted-foreground">{availableCount} available</span>{library.queueSupported && queue.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={clearQueue}><ListMusic aria-hidden="true" />Clear queue ({queue.length})</Button>}</div></div>{availableCount ? <ul className="space-y-3">{library.items.map((asset) => <AudioCard key={asset.id} asset={asset} mode="library" queueSupported={library.queueSupported} />)}</ul> : <div className="rounded-lg border border-border bg-card"><EmptyState icon={BookOpen} title={urlQuery ? "No audio matches this search" : "No generated audio is available"} description={urlQuery ? "Try another search term." : "Audio appears here only after an authorized audio source reports a playable asset."} /></div>}</section>

      <section aria-labelledby="recently-played-heading"><div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Your listening history</p><h2 id="recently-played-heading" className="mt-1 font-editorial text-xl tracking-tight">Recently played</h2></div><span className="text-xs tabular-nums text-muted-foreground">{library.recentlyPlayed.length}</span></div>{library.recentlyPlayed.length ? <ul className="space-y-3">{library.recentlyPlayed.map((asset) => <AudioCard key={asset.id} asset={asset} mode="recent" queueSupported={library.queueSupported} />)}</ul> : <div className="rounded-lg border border-border bg-card"><EmptyState icon={AudioLines} title="No listening history yet" description="Items appear here after the audio service records actual playback." /></div>}</section>

      {moreError && <p role="alert" className="text-sm text-destructive">{moreError}</p>}
      {cursor && urlPage.page < MAX_URL_PAGE && <div className="text-center"><Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}{loadingMore ? "Loading more audio..." : moreError ? "Retry loading more audio" : "Load more audio"}</Button></div>}
    </div>}
  </div>;
}
