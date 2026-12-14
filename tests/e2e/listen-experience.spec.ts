import { expect, test } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

function silentWave() {
  const samples = 8_000 * 30;
  const wave = Buffer.alloc(44 + samples);
  wave.write("RIFF", 0);
  wave.writeUInt32LE(36 + samples, 4);
  wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(8_000, 24);
  wave.writeUInt32LE(8_000, 28);
  wave.writeUInt16LE(1, 32);
  wave.writeUInt16LE(8, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(samples, 40);
  wave.fill(128, 44);
  return wave;
}

for (const viewport of [{ width: 375, height: 640 }, { width: 1366, height: 900 }]) {
  test(`Listen keeps one player through navigation at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
    const assets = ["First briefing", "Second briefing"].map((title, index) => ({
      id: `audio-${index}`, status: "ready", title, audioUrl: `https://media.example.test/${index}.wav`,
      resource: { type: "article", id: `article-${index}`, title }, durationSeconds: 30,
      transcript: index === 0 ? "Transcript supplied by the service." : null, actions: { queue: true },
    }));
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/audio/library") return route.fulfill({ status: 200, json: { data: { items: assets, recentlyPlayed: [], continueListening: [], capabilities: { queue: true, playbackRates: [1, 1.25] } }, page: { nextCursor: null } } });
      if (path.startsWith("/api/v1/audio/history/")) return route.fulfill({ status: 500, json: {} });
      return route.fulfill({ status: 404, json: {} });
    });
    await page.route("https://media.example.test/**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silentWave() }));
    await page.goto("/app/listen");
    await page.getByRole("button", { name: "Play First briefing" }).click();
    const player = page.getByRole("region", { name: "Audio player" });
    await expect(player.getByRole("button", { name: "Pause audio" })).toBeVisible();
    await page.locator("audio").evaluate((audio) => { audio.dataset.testInstance = "original"; });
    await page.getByRole("button", { name: "Add to queue: Second briefing" }).click();
    const expand = player.getByRole("button", { name: "Expand audio player" });
    await expand.focus();
    await page.keyboard.press("Enter");
    await expect(player.getByRole("button", { name: "Collapse audio player" })).toBeFocused();
    const seek = player.getByRole("slider", { name: "Seek audio" });
    await expect(seek).toBeEnabled();
    await seek.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(0);
    await player.getByText("Show transcript").click();
    await expect(player.getByText("Transcript supplied by the service.")).toBeVisible();
    await player.getByText("Queue (1)").click();
    await expect(player.getByText("Queue is kept in this session and cleared when the player closes.")).toBeVisible();
    expect(await player.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(viewport.height * 0.7 + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("link", { name: "First briefing" }).click();
    await expect(page).toHaveURL(/\/app\/articles\/article-0$/);
    await expect(player).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(1);
    await expect(page.locator("audio")).toHaveAttribute("data-test-instance", "original");
    await expect(player.getByRole("button", { name: "Pause audio" })).toBeVisible();
    const pause = player.getByRole("button", { name: "Pause audio" });
    await pause.focus();
    await page.keyboard.press("Space");
    await expect(player.getByRole("button", { name: "Play audio" })).toBeFocused();
    await expect(player.getByText(/Listening progress could not be saved/)).toBeVisible();
  });
}
