import { isRecord, optionalText, safeHttpUrl, validDate } from "@/lib/discover/contracts";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";

export type AudioResourceType = "article" | "document" | "research" | "topic" | "generated";
export type AudioResource = { type: AudioResourceType; id: string; title: string };
export type AudioAsset = {
  id: string;
  url: string;
  title: string;
  resource: AudioResource;
  durationSeconds: number | null;
  positionSeconds: number;
  lastPlayedAt: string | null;
  transcript: string | null;
  playbackRates: number[];
  queueSupported: boolean;
};
export type AudioLibrary = {
  items: AudioAsset[];
  recentlyPlayed: AudioAsset[];
  continueListening: AudioAsset[];
  playbackRates: number[];
  queueSupported: boolean;
  nextCursor: string | null;
};

const resourceTypes: AudioResourceType[] = ["article", "document", "research", "topic", "generated"];
const allowedPlaybackRates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function isSafeAudioId(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function parseRates(value: unknown) {
  if (!Array.isArray(value)) return null;
  const rates = value.filter((rate): rate is number => typeof rate === "number" && allowedPlaybackRates.includes(rate));
  if (rates.length !== value.length || !rates.includes(1) || new Set(rates).size !== rates.length) return null;
  return rates.sort((left, right) => left - right);
}

function parseResource(value: unknown): AudioResource | null {
  if (!isRecord(value) || !resourceTypes.includes(value.type as AudioResourceType) || !isSafeAudioId(value.id) || (value.type === "research" && !isNavigableResearchTaskId(value.id)) || typeof value.title !== "string" || !value.title.trim()) return null;
  return { type: value.type as AudioResourceType, id: value.id, title: value.title.trim() };
}

function parseAsset(value: unknown, libraryRates: number[], queueSupported: boolean): AudioAsset | null {
  if (!isRecord(value) || !isSafeAudioId(value.id) || value.status !== "ready" || typeof value.title !== "string" || !value.title.trim()) return null;
  const url = safeHttpUrl(value.audioUrl);
  const resource = parseResource(value.resource);
  const durationSeconds = value.durationSeconds;
  const positionSeconds = value.positionSeconds ?? 0;
  const playbackRates = value.playbackRates === undefined ? libraryRates : parseRates(value.playbackRates);
  if (!url || !resource || (durationSeconds !== null && durationSeconds !== undefined && (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds <= 0)) || typeof positionSeconds !== "number" || !Number.isFinite(positionSeconds) || positionSeconds < 0 || (typeof durationSeconds === "number" && positionSeconds > durationSeconds) || !playbackRates || playbackRates.some((rate) => !libraryRates.includes(rate))) return null;
  if (value.transcript !== undefined && value.transcript !== null && (typeof value.transcript !== "string" || value.transcript.length > 1_000_000)) return null;
  if (value.lastPlayedAt !== undefined && value.lastPlayedAt !== null && !validDate(value.lastPlayedAt)) return null;
  return {
    id: value.id,
    url,
    title: value.title.trim(),
    resource,
    durationSeconds: typeof durationSeconds === "number" ? durationSeconds : null,
    positionSeconds,
    lastPlayedAt: validDate(value.lastPlayedAt),
    transcript: optionalText(value.transcript),
    playbackRates,
    queueSupported: isRecord(value.actions) ? value.actions.queue === true && queueSupported : queueSupported,
  };
}

function parseAssets(value: unknown, rates: number[], queueSupported: boolean) {
  if (!Array.isArray(value)) return null;
  const assets = value.map((item) => parseAsset(item, rates, queueSupported));
  return assets.some((asset) => asset === null) ? null : assets as AudioAsset[];
}

export function parseAudioLibrary(value: unknown): AudioLibrary | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.capabilities)) return null;
  const caps = value.data.capabilities;
  if (typeof caps.queue !== "boolean") return null;
  const playbackRates = parseRates(caps.playbackRates);
  const items = parseAssets(value.data.items, playbackRates ?? [], caps.queue);
  const recentlyPlayed = parseAssets(value.data.recentlyPlayed, playbackRates ?? [], caps.queue);
  const continueListening = parseAssets(value.data.continueListening, playbackRates ?? [], caps.queue);
  if (!playbackRates || !items || !recentlyPlayed || !continueListening || !isRecord(value.page) || (value.page.nextCursor !== null && typeof value.page.nextCursor !== "string")) return null;
  if (continueListening.some((item) => item.positionSeconds <= 0 || (item.durationSeconds !== null && item.positionSeconds >= item.durationSeconds))) return null;
  return { items, recentlyPlayed, continueListening, playbackRates, queueSupported: caps.queue, nextCursor: value.page.nextCursor as string | null };
}

export function audioLibraryUrl(query: string, cursor: string | null = null) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/audio/library?${params.toString()}`;
}
