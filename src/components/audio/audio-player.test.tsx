import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioPlayer } from "./audio-player";

const player = vi.hoisted(() => ({
  item: { id: "audio-1", url: "https://media.example.test/audio.mp3", title: "Evening briefing", subtitle: "article · Policy update", playbackRates: [1, 1.25, 1.5], transcript: "Transcript from the audio service.", queueSupported: true },
  isPlaying: false,
  isBuffering: false,
  mediaReady: true,
  currentTime: 15,
  duration: 120,
  volume: 0.8,
  volumeSupported: true,
  error: null as string | null,
  unavailable: false,
  progressError: null as string | null,
  queue: [{ id: "audio-2", url: "https://media.example.test/next.mp3", title: "Next update" }],
  playbackRate: 1,
  play: vi.fn().mockResolvedValue(undefined),
  pause: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  setPlaybackRate: vi.fn(),
  playNext: vi.fn(),
  removeQueued: vi.fn(),
  close: vi.fn(),
}));

vi.mock("./audio-provider", () => ({ useAudioPlayer: () => player }));

afterEach(() => {
  cleanup();
  player.play.mockClear();
  player.pause.mockClear();
  player.seek.mockClear();
  player.setVolume.mockClear();
  player.setPlaybackRate.mockClear();
  player.playNext.mockClear();
  player.removeQueued.mockClear();
  player.close.mockClear();
});

describe("global audio player", () => {
  it("keeps a compact player and expands to accessible speed, volume, transcript and queue controls", () => {
    render(<AudioPlayer />);

    expect(screen.getByRole("region", { name: "Audio player" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Audio player" }).className).toContain("max-h-[70dvh]");
    expect(screen.queryByRole("combobox", { name: "Playback speed" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand audio player" }).getAttribute("aria-expanded")).toBe("false");
    const seek = screen.getByRole("slider", { name: "Seek audio" });
    expect(seek.className).toContain("h-8");
    fireEvent.change(seek, { target: { value: "35" } });
    fireEvent.click(screen.getByRole("button", { name: "Expand audio player" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Playback speed" }), { target: { value: "1.5" } });
    fireEvent.change(screen.getByRole("slider", { name: "Volume" }), { target: { value: "0.4" } });
    expect(player.seek).toHaveBeenCalledWith(35);
    expect(player.setPlaybackRate).toHaveBeenCalledWith(1.5);
    expect(player.setVolume).toHaveBeenCalledWith(0.4);
    expect(screen.getByText("Transcript from the audio service.")).toBeDefined();
    expect(screen.getByText("Next update")).toBeDefined();
    expect(screen.getByText("Queue is kept in this session and cleared when the player closes.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Play next: Next update" }));
    expect(player.playNext).toHaveBeenCalledOnce();
    const mobilePlayNext = screen.getByRole("button", { name: "Play next" });
    expect(mobilePlayNext.parentElement?.className).toContain("sm:hidden");
    fireEvent.click(mobilePlayNext);
    expect(player.playNext).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove Next update from queue" }));
    expect(player.removeQueued).toHaveBeenCalledWith("audio-2");
  });

  it("reflects current playback state in the mini-player control", () => {
    player.isPlaying = true;
    render(<AudioPlayer />);
    fireEvent.click(screen.getByRole("button", { name: "Pause audio" }));
    expect(player.pause).toHaveBeenCalledOnce();
    player.isPlaying = false;
  });

  it("hides playback and seek controls for unavailable media", () => {
    player.unavailable = true;
    player.error = "Unable to load or play this audio.";
    render(<AudioPlayer />);
    expect(screen.getByRole("alert").textContent).toContain("Unable to load");
    expect(screen.queryByRole("button", { name: "Play audio" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "Seek audio" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close audio player" })).toBeDefined();
    player.unavailable = false;
    player.error = null;
  });
});
