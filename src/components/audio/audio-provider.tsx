"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { safeHttpUrl } from "@/lib/discover/contracts";
import { isSafeAudioId } from "@/lib/audio/contracts";
import { notifyError } from "@/components/ui/notifications";
import * as React from "react";

export interface AudioItem {
  id?: string;
  url: string;
  title: string;
  subtitle?: string | null;
  resourceType?: string;
  resourceId?: string;
  durationSeconds?: number | null;
  resumePositionSeconds?: number;
  transcript?: string | null;
  playbackRates?: number[];
  queueSupported?: boolean;
}

export interface AudioPlayerContextValue {
  item: AudioItem | null;
  isPlaying: boolean;
  isBuffering: boolean;
  mediaReady: boolean;
  currentTime: number;
  duration: number | null;
  volume: number;
  volumeSupported: boolean;
  error: string | null;
  unavailable: boolean;
  progressError: string | null;
  progressSaveVersion: number;
  progressPending: boolean;
  queue: AudioItem[];
  playbackRate: number;
  load: (item: AudioItem) => void;
  play: () => Promise<void>;
  pause: () => void;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  enqueue: (item: AudioItem) => void;
  playNext: () => void;
  removeQueued: (id: string) => void;
  clearQueue: () => void;
  close: () => void;
}

type AudioPlayerActions = Pick<AudioPlayerContextValue, "load" | "play" | "pause" | "seek" | "setVolume" | "setPlaybackRate" | "enqueue" | "playNext" | "removeQueued" | "clearQueue" | "close">;
type AudioPlayerState = Omit<AudioPlayerContextValue, keyof AudioPlayerActions | "currentTime">;

const AudioPlayerActionsContext = React.createContext<AudioPlayerActions | null>(null);
const AudioPlayerStateContext = React.createContext<AudioPlayerState | null>(null);
const AudioPlayerProgressContext = React.createContext<number | null>(null);

function AudioPlayerProgressProvider({ setterRef, children }: { setterRef: React.MutableRefObject<React.Dispatch<React.SetStateAction<number>> | null>; children: React.ReactNode }) {
  const [currentTime, setCurrentTime] = React.useState(0);

  React.useEffect(() => {
    setterRef.current = setCurrentTime;
    return () => {
      setterRef.current = null;
    };
  }, [setterRef]);

  return <AudioPlayerProgressContext.Provider value={currentTime}>{children}</AudioPlayerProgressContext.Provider>;
}

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const itemRef = React.useRef<AudioItem | null>(null);
  const requestRef = React.useRef(0);
  const queueRef = React.useRef<AudioItem[]>([]);
  const lastSavedPositionRef = React.useRef(0);
  const progressRequestRef = React.useRef(false);
  const progressQueueRef = React.useRef<{ id: string; positionSeconds: number; durationSeconds: number | null; completed: boolean; itemVersion: number; positionVersion: number }[]>([]);
  const itemVersionRef = React.useRef(0);
  const positionVersionRef = React.useRef(0);
  const observedPositionRef = React.useRef(0);
  const completedRef = React.useRef(false);
  const resumePositionRef = React.useRef(0);
  const resumeSeekFailedRef = React.useRef(false);
  const playbackStartedRef = React.useRef(false);
  const positionChangedRef = React.useRef(false);
  const metadataLoadedRef = React.useRef(false);
  const unavailableRef = React.useRef(false);
  const currentTimeSetterRef = React.useRef<React.Dispatch<React.SetStateAction<number>> | null>(null);
  const [item, setItem] = React.useState<AudioItem | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [isBuffering, setIsBuffering] = React.useState(false);
  const [mediaReady, setMediaReady] = React.useState(false);
  const [duration, setDuration] = React.useState<number | null>(null);
  const [volume, setVolumeState] = React.useState(1);
  const [volumeSupported, setVolumeSupported] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [unavailable, setUnavailable] = React.useState(false);
  const [progressError, setProgressError] = React.useState<string | null>(null);
  const [progressSaveVersion, setProgressSaveVersion] = React.useState(0);
  const [progressPending, setProgressPending] = React.useState(false);
  const [queue, setQueue] = React.useState<AudioItem[]>([]);
  const [playbackRate, setPlaybackRateState] = React.useState(1);
  const setCurrentTime = React.useCallback((time: number) => currentTimeSetterRef.current?.(time), []);

  const updateQueue = React.useCallback((nextQueue: AudioItem[]) => {
    queueRef.current = nextQueue;
    setQueue(nextQueue);
  }, []);

  const observePosition = React.useCallback((position: number) => {
    if (!Number.isFinite(position) || resumePositionRef.current > 0) return;
    if (position < observedPositionRef.current || position < lastSavedPositionRef.current) {
      positionVersionRef.current += 1;
      lastSavedPositionRef.current = Math.max(0, position);
    }
    observedPositionRef.current = position;
  }, []);

  const adoptPlaybackPosition = React.useCallback((position: number) => {
    resumeSeekFailedRef.current = false;
    resumePositionRef.current = 0;
    positionVersionRef.current += 1;
    lastSavedPositionRef.current = Number.isFinite(position) ? Math.max(0, position) : 0;
    observedPositionRef.current = lastSavedPositionRef.current;
  }, []);

  const saveProgress = React.useCallback(async (force = false, completed = false) => {
    const audio = audioRef.current;
    const currentItem = itemRef.current;
    if (!audio || !isSafeAudioId(currentItem?.id) || !safeHttpUrl(currentItem.url) || (!force && completedRef.current)) return;
    if (!completed && !completedRef.current && !playbackStartedRef.current && !positionChangedRef.current && !resumePositionRef.current && !observedPositionRef.current) return;
    if (!force && progressRequestRef.current) return;
    // A later pause, switch, or close must not undo a recorded completion.
    completed ||= completedRef.current;
    const positionSeconds = resumePositionRef.current > 0
      ? resumePositionRef.current
      : Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0;
    const durationSeconds = metadataLoadedRef.current && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : currentItem.durationSeconds ?? null;
    if (!force && positionSeconds - lastSavedPositionRef.current < 15) return;
    if (completed) completedRef.current = true;
    progressQueueRef.current.push({ id: currentItem.id, positionSeconds, durationSeconds, completed, itemVersion: itemVersionRef.current, positionVersion: positionVersionRef.current });
    setProgressSaveVersion((version) => version + 1);
    setProgressPending(true);
    if (progressRequestRef.current) return;
    progressRequestRef.current = true;
    try {
      while (progressQueueRef.current.length > 0) {
        const snapshot = progressQueueRef.current.shift()!;
        try {
          const response = await fetch(`/api/v1/audio/history/${encodeURIComponent(snapshot.id)}`, {
            method: "PUT",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({ positionSeconds: snapshot.positionSeconds, durationSeconds: snapshot.durationSeconds, completed: snapshot.completed }),
          });
          if (!response.ok || response.status !== 200) throw new Error("progress_save");
          if (snapshot.itemVersion === itemVersionRef.current) {
            if (snapshot.positionVersion === positionVersionRef.current) lastSavedPositionRef.current = snapshot.positionSeconds;
            setProgressError(null);
          }
        } catch {
          // Even a synchronous fetch failure must be attributed after a switch or close.
          await Promise.resolve();
          if (snapshot.itemVersion === itemVersionRef.current) {
            setProgressError("Listening progress could not be saved. Continue listening may not resume from this point.");
          } else if (!progressQueueRef.current.some((queued) => queued.itemVersion === snapshot.itemVersion)) {
            notifyError("Listening progress for a previous audio item could not be saved. Continue listening may not resume from that point.");
          }
        } finally {
          setProgressSaveVersion((version) => version + 1);
        }
      }
    } finally {
      progressRequestRef.current = false;
      setProgressPending(false);
    }
  }, []);

  const load = React.useCallback((nextItem: AudioItem) => {
    const audio = audioRef.current;
    if (!audio) return;

    void saveProgress(true);
    requestRef.current += 1;
    itemVersionRef.current += 1;
    positionVersionRef.current += 1;
    observedPositionRef.current = 0;
    completedRef.current = false;
    resumeSeekFailedRef.current = false;
    playbackStartedRef.current = false;
    positionChangedRef.current = false;
    metadataLoadedRef.current = false;
    itemRef.current = null;
    audio.pause();
    itemRef.current = nextItem;
    if (nextItem.id && queueRef.current.some((queued) => queued.id === nextItem.id)) {
      updateQueue(queueRef.current.filter((queued) => queued.id !== nextItem.id));
    }
    setItem(nextItem);
    setIsPlaying(false);
    setIsBuffering(false);
    setMediaReady(false);
    setCurrentTime(0);
    setDuration(nextItem.durationSeconds ?? null);
    setError(null);
    setUnavailable(false);
    unavailableRef.current = false;
    setProgressError(null);
    resumePositionRef.current = nextItem.resumePositionSeconds ?? 0;
    lastSavedPositionRef.current = nextItem.resumePositionSeconds ?? 0;
    setPlaybackRateState(1);
    audio.playbackRate = 1;
    const url = safeHttpUrl(nextItem.url);
    if (!url) {
      audio.removeAttribute("src");
      audio.load();
      setError("This audio link is invalid or unavailable. Refresh the Listen library and try again.");
      setUnavailable(true);
      unavailableRef.current = true;
      return;
    }
    audio.src = url;
    audio.load();
  }, [saveProgress, setCurrentTime, updateQueue]);

  const play = React.useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !itemRef.current || unavailableRef.current) return;

    const request = ++requestRef.current;
    if (!resumeSeekFailedRef.current) setError(null);
    if (audio.paused) setIsBuffering(true);
    try {
      await audio.play();
    } catch (cause) {
      if (request !== requestRef.current || !itemRef.current) return;
      const blocked = cause instanceof DOMException && cause.name === "NotAllowedError";
      const unsupported = cause instanceof DOMException && cause.name === "NotSupportedError";
      setIsBuffering(false);
      setError(blocked
        ? "Playback was blocked by the browser. Press Play again to allow playback."
        : unsupported
          ? "This browser cannot play the supplied audio format. Try another audio item."
          : "Playback could not start. The authorized media link may have expired; refresh the Listen library and try again.");
      setUnavailable(!blocked);
      unavailableRef.current = !blocked;
    }
  }, []);

  const pause = React.useCallback(() => {
    requestRef.current += 1;
    audioRef.current?.pause();
    setIsPlaying(false);
    setIsBuffering(false);
  }, []);

  const seek = React.useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio || !itemRef.current || !Number.isFinite(time) || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    try {
      observePosition(audio.currentTime);
      audio.currentTime = Math.max(0, Math.min(time, audio.duration));
      positionChangedRef.current = true;
      resumePositionRef.current = 0;
      resumeSeekFailedRef.current = false;
      observePosition(audio.currentTime);
      completedRef.current = false;
      setCurrentTime(audio.currentTime);
    } catch {
      setError("Unable to seek in this audio.");
    }
  }, [observePosition, setCurrentTime]);

  const setVolume = React.useCallback((nextVolume: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(nextVolume)) return;
    const boundedVolume = Math.max(0, Math.min(1, nextVolume));
    try {
      audio.volume = boundedVolume;
      const actualVolume = audio.volume;
      setVolumeState(actualVolume);
      setVolumeSupported(Math.abs(actualVolume - boundedVolume) < 0.02);
    } catch {
      setVolumeSupported(false);
    }
  }, []);

  const setPlaybackRate = React.useCallback((rate: number) => {
    const audio = audioRef.current;
    const rates = itemRef.current?.playbackRates ?? [1];
    if (!audio || !rates.includes(rate) || !Number.isFinite(rate) || rate <= 0) return;
    audio.playbackRate = rate;
    setPlaybackRateState(rate);
  }, []);

  const enqueue = React.useCallback((nextItem: AudioItem) => {
    if (!nextItem.queueSupported || !isSafeAudioId(nextItem.id) || !safeHttpUrl(nextItem.url) || queueRef.current.some((queued) => queued.id === nextItem.id) || itemRef.current?.id === nextItem.id) return;
    updateQueue([...queueRef.current, nextItem]);
  }, [updateQueue]);

  const playNext = React.useCallback(() => {
    const [nextItem, ...remaining] = queueRef.current;
    if (!itemRef.current?.queueSupported || !nextItem) return;
    updateQueue(remaining);
    load(nextItem);
    void play();
  }, [load, play, updateQueue]);

  const removeQueued = React.useCallback((id: string) => {
    updateQueue(queueRef.current.filter((queued) => queued.id !== id));
  }, [updateQueue]);

  const clearQueue = React.useCallback(() => {
    updateQueue([]);
  }, [updateQueue]);

  const close = React.useCallback(() => {
    const audio = audioRef.current;
    void saveProgress(true);
    requestRef.current += 1;
    itemVersionRef.current += 1;
    positionVersionRef.current += 1;
    completedRef.current = false;
    resumeSeekFailedRef.current = false;
    playbackStartedRef.current = false;
    positionChangedRef.current = false;
    metadataLoadedRef.current = false;
    itemRef.current = null;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setItem(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setMediaReady(false);
    setCurrentTime(0);
    setDuration(null);
    setError(null);
    setUnavailable(false);
    unavailableRef.current = false;
    setProgressError(null);
    resumePositionRef.current = 0;
    clearQueue();
  }, [clearQueue, saveProgress, setCurrentTime]);

  const actions = React.useMemo<AudioPlayerActions>(() => ({ load, play, pause, seek, setVolume, setPlaybackRate, enqueue, playNext, removeQueued, clearQueue, close }), [load, play, pause, seek, setVolume, setPlaybackRate, enqueue, playNext, removeQueued, clearQueue, close]);
  const state = React.useMemo<AudioPlayerState>(() => ({ item, isPlaying, isBuffering, mediaReady, duration, volume, volumeSupported, error, unavailable, progressError, progressSaveVersion, progressPending, queue, playbackRate }), [item, isPlaying, isBuffering, mediaReady, duration, volume, volumeSupported, error, unavailable, progressError, progressSaveVersion, progressPending, queue, playbackRate]);

  return (
    <AudioPlayerActionsContext.Provider value={actions}>
      <AudioPlayerStateContext.Provider value={state}>
        <AudioPlayerProgressProvider setterRef={currentTimeSetterRef}>
          <audio
            ref={audioRef}
            preload="metadata"
            onLoadStart={() => {
              if (itemRef.current) setMediaReady(false);
            }}
            onPlay={(event) => {
              if (itemRef.current && !unavailableRef.current && !event.currentTarget.paused) {
                observePosition(event.currentTarget.currentTime);
                completedRef.current = false;
                setIsPlaying(true);
              }
            }}
            onPlaying={(event) => {
              if (itemRef.current && !unavailableRef.current && !event.currentTarget.paused) {
                playbackStartedRef.current = true;
                const resumeFailed = resumeSeekFailedRef.current;
                if (resumeFailed) adoptPlaybackPosition(event.currentTarget.currentTime);
                setIsPlaying(true);
                setIsBuffering(false);
                if (!resumeFailed) setError(null);
              }
            }}
            onWaiting={(event) => {
              if (itemRef.current && !unavailableRef.current && !event.currentTarget.paused) setIsBuffering(true);
            }}
            onPause={(event) => {
              if (itemRef.current && event.currentTarget.paused) {
                setIsPlaying(false);
                setIsBuffering(false);
                void saveProgress(true);
              }
            }}
            onEnded={(event) => {
              if (itemRef.current && event.currentTarget.ended) {
                observePosition(event.currentTarget.currentTime);
                setIsPlaying(false);
                setIsBuffering(false);
                void saveProgress(true, true);
                if (itemRef.current.queueSupported && queueRef.current.length > 0) playNext();
              }
            }}
            onTimeUpdate={(event) => {
              if (itemRef.current) {
                observePosition(event.currentTarget.currentTime);
                setCurrentTime(event.currentTarget.currentTime);
                if (itemRef.current.id && event.currentTarget.currentTime - lastSavedPositionRef.current >= 15) void saveProgress();
              }
            }}
            onDurationChange={(event) => {
              if (itemRef.current) {
                const nextDuration = event.currentTarget.duration;
                setDuration(Number.isFinite(nextDuration) ? nextDuration : null);
                setMediaReady(Number.isFinite(nextDuration) && nextDuration > 0);
              }
            }}
            onLoadedMetadata={(event) => {
              if (!itemRef.current) return;
              metadataLoadedRef.current = true;
              const nextDuration = event.currentTarget.duration;
              setDuration(Number.isFinite(nextDuration) ? nextDuration : null);
              setMediaReady(true);
              const resumePosition = resumePositionRef.current;
              if (resumePosition > 0 && Number.isFinite(nextDuration)) {
                try {
                  event.currentTarget.currentTime = Math.min(resumePosition, Math.max(0, nextDuration - 0.25));
                  setCurrentTime(event.currentTarget.currentTime);
                  resumePositionRef.current = 0;
                  resumeSeekFailedRef.current = false;
                  observePosition(event.currentTarget.currentTime);
                } catch {
                  resumeSeekFailedRef.current = true;
                  if (playbackStartedRef.current) adoptPlaybackPosition(event.currentTarget.currentTime);
                  setError("Unable to resume this audio at the saved position.");
                }
              } else if (resumePosition > 0) {
                resumeSeekFailedRef.current = true;
                if (playbackStartedRef.current) adoptPlaybackPosition(event.currentTarget.currentTime);
                setError("Unable to resume this audio at the saved position.");
              }
            }}
            onError={(event) => {
              if (itemRef.current && event.currentTarget.error) {
                requestRef.current += 1;
                setIsPlaying(false);
                setIsBuffering(false);
                setMediaReady(false);
                const code = event.currentTarget.error.code;
                setError(code === 2
                  ? "The audio request failed. Its authorized media link may have expired; refresh the Listen library and try again."
                  : code === 3
                    ? "The browser could not decode this audio. Try another available item."
                    : code === 4
                      ? "This audio format is unsupported or its authorized media link has expired. Refresh the Listen library and try again."
                      : "The audio could not be loaded. Refresh the Listen library and try again.");
                setUnavailable(true);
                unavailableRef.current = true;
              }
            }}
            onVolumeChange={(event) => setVolumeState(event.currentTarget.volume)}
          />
          {children}
        </AudioPlayerProgressProvider>
      </AudioPlayerStateContext.Provider>
    </AudioPlayerActionsContext.Provider>
  );
}

export function useAudioPlayerActions(): AudioPlayerActions {
  const context = React.useContext(AudioPlayerActionsContext);
  if (!context) throw new Error("useAudioPlayer must be used within an AudioProvider");
  return context;
}

export function useAudioPlayerState(): AudioPlayerState {
  const context = React.useContext(AudioPlayerStateContext);
  if (!context) throw new Error("useAudioPlayer must be used within an AudioProvider");
  return context;
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const state = useAudioPlayerState();
  const actions = useAudioPlayerActions();
  const currentTime = React.useContext(AudioPlayerProgressContext);
  if (currentTime === null) throw new Error("useAudioPlayer must be used within an AudioProvider");
  return { ...state, ...actions, currentTime };
}
