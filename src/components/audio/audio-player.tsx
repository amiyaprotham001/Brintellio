"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, ListMusic, LoaderCircle, Pause, Play, SkipForward, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAudioPlayer } from "./audio-provider";

function formatTime(time: number) {
  const seconds = Math.floor(Math.max(0, time));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remainingSeconds}`
    : `${minutes}:${remainingSeconds}`;
}

function describeTime(time: number) {
  const seconds = Math.floor(Math.max(0, time));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [
    hours ? `${hours} ${hours === 1 ? "hour" : "hours"}` : null,
    minutes ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : null,
    `${remainingSeconds} ${remainingSeconds === 1 ? "second" : "seconds"}`,
  ].filter(Boolean).join(" ");
}

export function AudioPlayer() {
  const { item, isPlaying, isBuffering, mediaReady, currentTime, duration, volume, volumeSupported, error, unavailable, progressError, queue, playbackRate, play, pause, seek, setVolume, setPlaybackRate, playNext, removeQueued, close } = useAudioPlayer();
  const [expanded, setExpanded] = useState(false);
  if (!item) return null;

  const canSeek = mediaReady && duration !== null && duration > 0;
  const position = canSeek ? Math.min(currentTime, duration) : 0;
  const playLabel = isPlaying ? "Pause audio" : isBuffering ? "Cancel audio loading" : "Play audio";

  return (
    <section data-motion="content" aria-label="Audio player" tabIndex={0} className="sticky bottom-0 z-40 max-h-[70dvh] shrink-0 overflow-y-auto border-t border-border bg-card px-3 py-3 text-card-foreground shadow-popover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-2">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {!unavailable && <Button type="button" size="icon" className="size-11 shrink-0 rounded-full shadow-soft" aria-label={playLabel} onClick={() => isPlaying || isBuffering ? pause() : void play()}>
            {isBuffering && !isPlaying ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" className="translate-x-px" />}
          </Button>}
          {!unavailable && item.queueSupported && queue.length > 0 && <Button type="button" variant="outline" size="icon" className="hidden shrink-0 sm:inline-flex" aria-label={`Play next: ${queue[0]?.title}`} onClick={playNext}><SkipForward aria-hidden="true" /></Button>}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" title={item.title}>{item.title}</p>
            {item.subtitle && <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>}
          </div>
          {isBuffering && <span role="status" className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex"><LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />{isPlaying ? "Buffering" : "Loading audio"}</span>}
          {!unavailable && expanded && (item.playbackRates?.length ?? 0) > 1 && <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><span className="sr-only">Playback speed</span><select aria-label="Playback speed" value={playbackRate} onChange={(event) => setPlaybackRate(Number(event.target.value))} className="h-10 rounded-md border border-input bg-background px-2 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{item.playbackRates?.map((rate) => <option key={rate} value={rate}>{rate}x</option>)}</select></label>}
          <Button type="button" variant="ghost" size="icon" aria-label={expanded ? "Collapse audio player" : "Expand audio player"} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
            {expanded ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Close audio player" onClick={close}><X aria-hidden="true" /></Button>
        </div>

        {!unavailable && <div className="flex min-w-0 items-center gap-2 text-xs tabular-nums text-muted-foreground sm:gap-3">
          <span aria-hidden="true" className="w-10 shrink-0 text-right">{formatTime(currentTime)}</span>
          <input
            type="range"
            aria-label="Seek audio"
            aria-valuetext={canSeek ? `${describeTime(position)} of ${describeTime(duration)}` : "Waiting for audio duration"}
            min={0}
            max={canSeek ? duration : 0}
            step="any"
            value={position}
            disabled={!canSeek}
            onChange={(event) => seek(Number(event.currentTarget.value))}
            className="h-8 min-w-0 flex-1 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-45 motion-safe:transition-opacity"
          />
          <span aria-hidden="true" className="w-10 shrink-0">{duration === null ? "--:--" : formatTime(duration)}</span>
        </div>}

        {expanded && !unavailable && <label className="flex items-center gap-3 text-xs text-muted-foreground"><Volume2 aria-hidden="true" className="size-4 shrink-0" /><span className="shrink-0">Volume</span><input aria-label="Volume" type="range" min={0} max={1} step={0.05} value={volume} disabled={!volumeSupported} onChange={(event) => setVolume(Number(event.currentTarget.value))} className="h-8 min-w-0 max-w-md flex-1 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-50" /><span className="w-10 text-right tabular-nums">{Math.round(volume * 100)}%</span></label>}
        {expanded && !volumeSupported && <p role="status" className="text-xs text-muted-foreground">This device manages audio volume. Use its hardware or system controls.</p>}
        {isBuffering && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground sm:hidden"><LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />{isPlaying ? "Buffering audio..." : "Loading audio..."}</p>}
        {error && <div className="flex flex-col gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"><p role="alert">{error}</p>{unavailable && <Link href="/app/listen" className="shrink-0 rounded-sm font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Open Listen library</Link>}</div>}
        {progressError && <p role="status" className="text-xs text-muted-foreground">{progressError}</p>}

        {expanded && !unavailable && <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
          {item.transcript && <details data-motion="disclosure" className="min-w-0 text-xs sm:col-span-2"><summary className="flex min-h-10 cursor-pointer items-center font-medium underline decoration-border underline-offset-2">Show transcript</summary><div className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted/30 p-3 leading-relaxed [overflow-wrap:anywhere]">{item.transcript}</div></details>}
          {!unavailable && item.queueSupported && queue.length > 0 && <details data-motion="disclosure" className="min-w-0 text-xs sm:col-span-2"><summary className="flex min-h-10 cursor-pointer items-center gap-1 font-medium"><ListMusic aria-hidden="true" className="size-3.5" />Queue ({queue.length})</summary><p className="text-muted-foreground">Queue is kept in this session and cleared when the player closes.</p><div className="flex justify-end sm:hidden"><Button type="button" variant="outline" size="sm" onClick={playNext}><SkipForward aria-hidden="true" />Play next</Button></div><ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">{queue.map((queued) => <li key={queued.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border px-3 py-2"><span className="min-w-0 flex-1 truncate">{queued.title}</span>{queued.id && <Button type="button" variant="ghost" size="sm" className="h-8 px-2" aria-label={`Remove ${queued.title} from queue`} onClick={() => removeQueued(queued.id as string)}>Remove</Button>}</li>)}</ul></details>}
          {!item.transcript && (!item.queueSupported || queue.length === 0) && <p className="text-xs text-muted-foreground sm:col-span-2">No transcript or queued items are available for this audio.</p>}
        </div>}
      </div>
    </section>
  );
}
