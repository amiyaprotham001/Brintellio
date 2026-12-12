import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioProvider, useAudioPlayer, useAudioPlayerActions, type AudioItem } from "./audio-provider";

const first: AudioItem = { id: "audio-1", url: "https://media.example.test/one.mp3", title: "First recording", resumePositionSeconds: 20, durationSeconds: 100, playbackRates: [1, 1.5], queueSupported: true };
const second: AudioItem = { id: "audio-2", url: "https://media.example.test/two.mp3", title: "Second recording", playbackRates: [1], queueSupported: true };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Harness() {
  const audio = useAudioPlayer();
  return <div>
    <button type="button" onClick={() => audio.load(first)}>Load first</button>
    <button type="button" onClick={() => audio.enqueue(second)}>Queue second</button>
    <button type="button" onClick={audio.playNext}>Play next</button>
    <button type="button" onClick={() => void audio.play()}>Play current</button>
    <label>Playback speed<select aria-label="Test playback speed" value={audio.playbackRate} onChange={(event) => audio.setPlaybackRate(Number(event.target.value))}><option value={1}>1x</option><option value={1.5}>1.5x</option></select></label>
    <label>Test seek<input aria-label="Test seek" type="range" value={audio.currentTime} onChange={(event) => audio.seek(Number(event.target.value))} /></label>
    <label>Test volume<input aria-label="Test volume" type="range" min={0} max={1} step={0.05} value={audio.volume} onChange={(event) => audio.setVolume(Number(event.target.value))} /></label>
    <p data-testid="current-item">{audio.item?.title ?? "No item"}</p>
    <p data-testid="current-time">{audio.currentTime}</p>
    <p data-testid="media-ready">{String(audio.mediaReady)}</p>
    <p data-testid="is-playing">{String(audio.isPlaying)}</p>
    <p data-testid="is-buffering">{String(audio.isBuffering)}</p>
    <p data-testid="volume">{audio.volume}</p>
    <p data-testid="volume-supported">{String(audio.volumeSupported)}</p>
    <p data-testid="queue-count">{audio.queue.length}</p>
    <p data-testid="playback-error">{audio.error ?? ""}</p>
    <p data-testid="unavailable">{String(audio.unavailable)}</p>
  </div>;
}

function StableActionsConsumer() {
  useAudioPlayerActions();
  const renders = useRef(0);
  renders.current += 1;
  return <p data-testid="actions-consumer-renders">{renders.current}</p>;
}

function installMediaMethods() {
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
}

describe("global audio provider", () => {
  it("resumes at the authorized position and persists actual playback progress", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<AudioProvider><><Harness /><StableActionsConsumer /></></AudioProvider>);

    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    expect(screen.getByTestId("current-time").textContent).toBe("20");
    expect(screen.getByTestId("media-ready").textContent).toBe("true");
    expect(audio.currentTime).toBe(20);
    const actionConsumerRenderCount = screen.getByTestId("actions-consumer-renders").textContent;
    audio.currentTime = 21;
    fireEvent.timeUpdate(audio);
    expect(screen.getByTestId("actions-consumer-renders").textContent).toBe(actionConsumerRenderCount);
    await user.selectOptions(screen.getByRole("combobox", { name: "Test playback speed" }), "1.5");
    expect(audio.playbackRate).toBe(1.5);

    audio.currentTime = 38;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/audio/history/audio-1", expect.objectContaining({ method: "PUT", body: JSON.stringify({ positionSeconds: 38, durationSeconds: 100, completed: false }) })));
  });

  it("tracks actual media readiness, play/buffer/pause events, seek and volume", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, "volume", { configurable: true, writable: true, value: 1 });
    expect(screen.getByTestId("media-ready").textContent).toBe("false");
    fireEvent.loadedMetadata(audio);
    expect(screen.getByTestId("media-ready").textContent).toBe("true");

    fireEvent.change(screen.getByRole("slider", { name: "Test seek" }), { target: { value: "45" } });
    expect(audio.currentTime).toBe(45);
    expect(screen.getByTestId("current-time").textContent).toBe("45");
    fireEvent.change(screen.getByRole("slider", { name: "Test volume" }), { target: { value: "0.35" } });
    expect(audio.volume).toBe(0.35);
    expect(screen.getByTestId("volume").textContent).toBe("0.35");

    await user.click(screen.getByRole("button", { name: "Play current" }));
    expect(screen.getByTestId("is-playing").textContent).toBe("false");
    Object.defineProperty(audio, "paused", { configurable: true, get: () => false });
    fireEvent.play(audio);
    expect(screen.getByTestId("is-playing").textContent).toBe("true");
    fireEvent.waiting(audio);
    expect(screen.getByTestId("is-buffering").textContent).toBe("true");
    fireEvent.playing(audio);
    expect(screen.getByTestId("is-buffering").textContent).toBe("false");
    Object.defineProperty(audio, "paused", { configurable: true, get: () => true });
    fireEvent.pause(audio);
    expect(screen.getByTestId("is-playing").textContent).toBe("false");
  });

  it("reports when browser or device volume is not controllable", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "volume", { configurable: true, get: () => 1, set: () => undefined });

    fireEvent.change(screen.getByRole("slider", { name: "Test volume" }), { target: { value: "0.35" } });
    expect(screen.getByTestId("volume-supported").textContent).toBe("false");
  });

  it("supports a capability-gated in-session queue and removes the completed item", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Queue second" }));
    expect(screen.getByTestId("queue-count").textContent).toBe("1");
    await user.click(screen.getByRole("button", { name: "Play next" }));
    expect(screen.getByTestId("current-item").textContent).toBe("Second recording");
    expect(screen.getByTestId("queue-count").textContent).toBe("0");
    expect((container.querySelector("audio") as HTMLAudioElement).src).toBe(second.url);
  });

  it("keeps browser autoplay denial recoverable but stops controls after a media failure", async () => {
    const user = userEvent.setup();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new DOMException("blocked", "NotAllowedError"));
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Play current" }));
    await waitFor(() => expect(screen.getByTestId("playback-error").textContent).toContain("blocked by the browser"));
    expect(screen.getByTestId("unavailable").textContent).toBe("false");
    expect(play).toHaveBeenCalledOnce();

    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "error", { configurable: true, value: { code: 4 } });
    fireEvent.error(audio);
    expect(screen.getByTestId("unavailable").textContent).toBe("true");
  });
});
