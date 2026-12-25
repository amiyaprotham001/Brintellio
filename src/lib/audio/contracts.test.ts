import { describe, expect, it } from "vitest";
import { audioLibraryUrl, parseAudioLibrary } from "./contracts";

const audio = {
  id: "audio-1",
  status: "ready",
  title: "Morning briefing",
  audioUrl: "https://media.example.test/signed/audio-1.mp3",
  resource: { type: "article", id: "article-1", title: "Markets update" },
  durationSeconds: 600,
  positionSeconds: 90,
  lastPlayedAt: "2026-12-10T10:00:00.000Z",
  transcript: "Transcript text from the service.",
  actions: { queue: true },
};

describe("audio library contracts", () => {
  it("parses only ready HTTPS assets and preserves source, progress, transcript, and capabilities", () => {
    const parsed = parseAudioLibrary({ data: {
      items: [audio],
      recentlyPlayed: [audio],
      continueListening: [audio],
      capabilities: { queue: true, playbackRates: [0.75, 1, 1.25, 1.5] },
    }, page: { nextCursor: null } });
    expect(parsed?.items[0]).toMatchObject({ id: "audio-1", url: "https://media.example.test/signed/audio-1.mp3", resource: { type: "article", id: "article-1" }, durationSeconds: 600, positionSeconds: 90, transcript: "Transcript text from the service.", queueSupported: true });
    expect(parsed?.playbackRates).toEqual([0.75, 1, 1.25, 1.5]);
  });

  it("rejects insecure, non-ready, malformed resume and unsupported playback metadata", () => {
    const base = { data: { items: [audio], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } };
    expect(parseAudioLibrary({ ...base, data: { ...base.data, items: [{ ...audio, audioUrl: "http://media.example.test/audio.mp3" }] } })).toBeNull();
    expect(parseAudioLibrary({ ...base, data: { ...base.data, items: [{ ...audio, status: "processing" }] } })).toBeNull();
    expect(parseAudioLibrary({ ...base, data: { ...base.data, continueListening: [{ ...audio, positionSeconds: 600 }] } })).toBeNull();
    expect(parseAudioLibrary({ ...base, data: { ...base.data, capabilities: { queue: true, playbackRates: [1, 1] } } })).toBeNull();
  });

  it.each(["", "  ", ".", "..", "a\nb", "\ud800"])("rejects unsafe resource and audio IDs: %s", (id) => {
    const base = { data: { items: [audio], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } };
    expect(parseAudioLibrary({ ...base, data: { ...base.data, items: [{ ...audio, resource: { ...audio.resource, id } }] } })).toBeNull();
    expect(parseAudioLibrary({ ...base, data: { ...base.data, items: [{ ...audio, id }] } })).toBeNull();
  });

  it("accepts encoded route characters but rejects invalid research task IDs", () => {
    const base = { data: { items: [{ ...audio, resource: { ...audio.resource, id: "a/%2F" } }], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } };
    expect(parseAudioLibrary(base)?.items[0].resource.id).toBe("a/%2F");
    expect(parseAudioLibrary({ ...base, data: { ...base.data, items: [{ ...audio, resource: { type: "research", id: "a".repeat(201), title: "Research" } }] } })).toBeNull();
  });

  it("parses generated audio without inventing a source navigation target", () => {
    const generated = { ...audio, resource: { type: "generated", id: "job-1", title: "Generated audio" }, transcript: null, actions: { queue: false } };
    const parsed = parseAudioLibrary({ data: { items: [generated], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } });
    expect(parsed?.items[0]?.resource.type).toBe("generated");
  });

  it("requires item playback rates to be a subset of global capabilities", () => {
    const base = { data: { items: [{ ...audio, playbackRates: [1, 1.5] }], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } };
    expect(parseAudioLibrary(base)).toBeNull();
    expect(parseAudioLibrary({ ...base, data: { ...base.data, capabilities: { queue: false, playbackRates: [0.75, 1, 1.5] } } })?.items[0].playbackRates).toEqual([1, 1.5]);
  });

  it("builds a server-side audio library search URL", () => {
    expect(audioLibraryUrl(" briefing ", "page+1")).toBe("/api/v1/audio/library?q=briefing&cursor=page%2B1");
  });
});
