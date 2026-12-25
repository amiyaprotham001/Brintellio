import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { AudioProvider, useAudioPlayer, useAudioPlayerActions, type AudioItem } from "./audio-provider";

const notifications = vi.hoisted(() => ({ notifyError: vi.fn() }));
vi.mock("@/components/ui/notifications", () => notifications);

const first: AudioItem = { id: "audio-1", url: "https://media.example.test/one.mp3", title: "First recording", resumePositionSeconds: 20, durationSeconds: 100, playbackRates: [1, 1.5], queueSupported: true };
const second: AudioItem = { id: "audio-2", url: "https://media.example.test/two.mp3", title: "Second recording", playbackRates: [1], queueSupported: true };
const third: AudioItem = { id: "audio-3", url: "https://media.example.test/three.mp3", title: "Third recording", queueSupported: true };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function Harness() {
  const audio = useAudioPlayer();
  return <div>
    <button type="button" onClick={() => audio.load(first)}>Load first</button>
    <button type="button" onClick={() => audio.load(second)}>Load second</button>
    <button type="button" onClick={() => audio.load({ ...second, url: "javascript:alert(1)" })}>Load invalid</button>
    <button type="button" onClick={() => audio.load({ ...second, id: ".." })}>Load unsafe id</button>
    <button type="button" onClick={() => audio.enqueue({ ...third, id: ".." })}>Queue unsafe id</button>
    <button type="button" onClick={() => audio.enqueue({ ...third, url: "http://media.example.test/unsafe.mp3" })}>Queue invalid</button>
    <button type="button" onClick={() => audio.enqueue(second)}>Queue second</button>
    <button type="button" onClick={() => audio.enqueue(third)}>Queue third</button>
    <button type="button" onClick={audio.playNext}>Play next</button>
    <button type="button" onClick={() => void audio.play()}>Play current</button>
    <button type="button" onClick={audio.close}>Close</button>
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
    <p data-testid="progress-error">{audio.progressError ?? ""}</p>
    <p data-testid="progress-save-version">{audio.progressSaveVersion}</p>
    <p data-testid="progress-pending">{String(audio.progressPending)}</p>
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("global audio provider", () => {
  it("resumes at the authorized position and persists actual playback progress", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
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

  it("rejects unsafe URLs at the shared player boundary without replaying the previous source", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200 }));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Queue invalid" }));
    expect(screen.getByTestId("queue-count").textContent).toBe("0");
    await user.click(screen.getByRole("button", { name: "Load invalid" }));
    expect((container.querySelector("audio") as HTMLAudioElement).getAttribute("src")).toBeNull();
    expect(screen.getByTestId("unavailable").textContent).toBe("true");
    expect(screen.getByTestId("playback-error").textContent).toContain("invalid or unavailable");
    await user.click(screen.getByRole("button", { name: "Play current" }));
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("does not create history for an item closed without playback or a saved position", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load second" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("invalidates resume snapshots when a save is queued and when it settles", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    fireEvent.pause(audio);
    expect(screen.getByTestId("progress-pending").textContent).toBe("true");
    expect(screen.getByTestId("progress-save-version").textContent).toBe("1");
    await act(async () => pending.resolve({ ok: false, status: 500 }));
    await waitFor(() => expect(screen.getByTestId("progress-error").textContent).toContain("could not be saved"));
    expect(screen.getByTestId("progress-save-version").textContent).toBe("2");
    expect(screen.getByTestId("progress-pending").textContent).toBe("false");
    fireEvent.pause(audio);
    await waitFor(() => expect(screen.getByTestId("progress-save-version").textContent).toBe("4"));
  });

  it("never writes history or queues an unsafe audio ID", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Queue unsafe id" }));
    expect(screen.getByTestId("queue-count").textContent).toBe("0");
    await user.click(screen.getByRole("button", { name: "Load unsafe id" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(fetchMock).not.toHaveBeenCalled();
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

  it("preserves a media error when an earlier play request rejects", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<void>();
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(pending.promise);
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Play current" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "error", { configurable: true, value: { code: 3 } });
    fireEvent.error(audio);
    await act(async () => pending.reject(new DOMException("blocked", "NotAllowedError")));
    expect(screen.getByTestId("playback-error").textContent).toContain("could not decode");
    expect(screen.getByTestId("unavailable").textContent).toBe("true");
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    expect(screen.getByTestId("playback-error").textContent).toContain("could not decode");
  });

  it("serializes forced pause, switch and close saves captured during an in-flight save", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 38;
    fireEvent.timeUpdate(audio);
    audio.currentTime = 45;
    fireEvent.pause(audio);
    audio.currentTime = 50;
    await user.click(screen.getByRole("button", { name: "Load second" }));
    audio.currentTime = 7;
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ ok: false, status: 500 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)])).toEqual([
      ["/api/v1/audio/history/audio-1", { positionSeconds: 38, durationSeconds: 100, completed: false }],
      ["/api/v1/audio/history/audio-1", { positionSeconds: 45, durationSeconds: 100, completed: false }],
      ["/api/v1/audio/history/audio-1", { positionSeconds: 50, durationSeconds: 100, completed: false }],
      ["/api/v1/audio/history/audio-2", { positionSeconds: 7, durationSeconds: null, completed: false }],
    ]);
    expect(screen.getByTestId("progress-error").textContent).toBe("");
  });

  it("retains a queued completion when playback advances to the next item", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Queue second" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 38;
    fireEvent.timeUpdate(audio);
    audio.currentTime = 100;
    fireEvent.ended(audio);
    expect(screen.getByTestId("current-item").textContent).toBe("Second recording");
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1]).toEqual(["/api/v1/audio/history/audio-1", expect.objectContaining({ body: JSON.stringify({ positionSeconds: 100, durationSeconds: 100, completed: true }) })]);
    expect(fetchMock.mock.calls[2]).toEqual(["/api/v1/audio/history/audio-1", expect.objectContaining({ body: JSON.stringify({ positionSeconds: 100, durationSeconds: 100, completed: true }) })]);
  });

  it("retries a failed completion as completed when the player closes", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 100;
    fireEvent.ended(audio);
    await act(async () => pending.resolve({ ok: false, status: 500 }));
    expect(screen.getByTestId("progress-error").textContent).toContain("could not be saved");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ positionSeconds: 100, durationSeconds: 100, completed: true });
  });

  it.each(["switch", "close"])("preserves the resume position when %s happens before metadata", async (action) => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    await user.click(screen.getByRole("button", { name: action === "switch" ? "Load second" : "Close" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/audio/history/audio-1", expect.objectContaining({ body: JSON.stringify({ positionSeconds: 20, durationSeconds: 100, completed: false }) })));
  });

  it("keeps the saved resume position if applying it fails", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, get: () => 0, set: () => { throw new Error("seek failed"); } });
    fireEvent.loadedMetadata(audio);
    expect(screen.getByTestId("playback-error").textContent).toContain("Unable to resume");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/audio/history/audio-1", expect.objectContaining({ body: JSON.stringify({ positionSeconds: 20, durationSeconds: 100, completed: false }) })));
  });

  it("does not apply an older item's save result to the current item", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 80;
    fireEvent.timeUpdate(audio);
    await user.click(screen.getByRole("button", { name: "Load second" }));
    audio.currentTime = 0;
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    audio.currentTime = 16;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/v1/audio/history/audio-2", expect.objectContaining({ body: JSON.stringify({ positionSeconds: 16, durationSeconds: null, completed: false }) })));
  });

  it.each(["switch", "close"])("notifies about a failed outgoing save after %s without contaminating current state", async (action) => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise);
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 30;
    await user.click(screen.getByRole("button", { name: action === "switch" ? "Load second" : "Close" }));
    await act(async () => pending.resolve({ ok: false, status: 500 }));
    expect(notifications.notifyError).toHaveBeenCalledOnce();
    expect(notifications.notifyError).toHaveBeenCalledWith(expect.stringContaining("previous audio item could not be saved"));
    expect(screen.getByTestId("progress-error").textContent).toBe("");
    expect(screen.getByTestId("current-item").textContent).toBe(action === "switch" ? "Second recording" : "No item");
  });

  it("notifies if an outgoing save fails synchronously during a switch", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("network failure"); }));
    render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Load second" }));
    expect(notifications.notifyError).toHaveBeenCalledOnce();
    expect(screen.getByTestId("progress-error").textContent).toBe("");
  });

  it.each([true, false])("reports only the latest outgoing save failure when the retry succeeds: %s", async (succeeds) => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: succeeds, status: succeeds ? 200 : 500 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Queue second" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 100;
    fireEvent.ended(audio);
    await act(async () => pending.resolve({ ok: false, status: 500 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(notifications.notifyError).toHaveBeenCalledTimes(succeeds ? 0 : 1);
  });

  it("records real playback after a failed resume seek without losing the pre-playback position", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    let position = 0;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, get: () => position, set: () => { throw new Error("seek failed"); } });
    fireEvent.loadedMetadata(audio);
    fireEvent.pause(audio);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).positionSeconds).toBe(20);
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    expect(screen.getByTestId("playback-error").textContent).toContain("Unable to resume");
    position = 16;
    fireEvent.timeUpdate(audio);
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ positionSeconds: 16, durationSeconds: 100, completed: false });
  });

  it("uses actual progress when resume seeking fails after playback has already started", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    let position = 2;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, get: () => position, set: () => { throw new Error("seek failed"); } });
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    fireEvent.loadedMetadata(audio);
    position = 18;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).positionSeconds).toBe(18);
  });

  it.each([NaN, Infinity])("uses actual progress after nonfinite metadata duration %s", async (duration) => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: duration });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    fireEvent.pause(audio);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).positionSeconds).toBe(20);
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    audio.currentTime = 16;
    fireEvent.timeUpdate(audio);
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ positionSeconds: 16, durationSeconds: 100, completed: false });
  });

  it("adopts playback already started before nonfinite metadata arrives", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: Infinity });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 2 });
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.playing(audio);
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 18;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).positionSeconds).toBe(18);
  });

  it("saves periodic progress after a backward seek even when an older save finishes later", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 80;
    fireEvent.timeUpdate(audio);
    fireEvent.change(screen.getByRole("slider", { name: "Test seek" }), { target: { value: "10" } });
    audio.currentTime = 26;
    fireEvent.timeUpdate(audio);
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ positionSeconds: 26, durationSeconds: 100, completed: false });
  });

  it("resets the periodic threshold after seeking behind an already saved position", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 80;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByRole("slider", { name: "Test seek" }), { target: { value: "10" } });
    audio.currentTime = 26;
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).positionSeconds).toBe(26);
  });

  it("saves periodic progress on replay after completion", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    const pending = deferred<{ ok: boolean; status: number }>();
    const fetchMock = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "duration", { configurable: true, value: 100 });
    Object.defineProperty(audio, "currentTime", { configurable: true, writable: true, value: 0 });
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 100;
    fireEvent.ended(audio);
    audio.currentTime = 0;
    Object.defineProperty(audio, "paused", { configurable: true, value: false });
    fireEvent.play(audio);
    audio.currentTime = 16;
    fireEvent.timeUpdate(audio);
    await act(async () => pending.resolve({ ok: true, status: 200 }));
    fireEvent.timeUpdate(audio);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ positionSeconds: 16, durationSeconds: 100, completed: false });
  });

  it("removes a manually loaded queued item without disturbing the remaining queue", async () => {
    const user = userEvent.setup();
    installMediaMethods();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200 }));
    const { container } = render(<AudioProvider><Harness /></AudioProvider>);
    await user.click(screen.getByRole("button", { name: "Load first" }));
    await user.click(screen.getByRole("button", { name: "Queue second" }));
    await user.click(screen.getByRole("button", { name: "Queue third" }));
    await user.click(screen.getByRole("button", { name: "Load second" }));
    expect(screen.getByTestId("queue-count").textContent).toBe("1");
    const audio = container.querySelector("audio") as HTMLAudioElement;
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    fireEvent.ended(audio);
    expect(screen.getByTestId("current-item").textContent).toBe("Third recording");
    expect(screen.getByTestId("queue-count").textContent).toBe("0");
  });
});
