import { expect, test } from "@playwright/test";

test("public entry page remains usable across mobile through wide desktop", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const widths = [320, 375, 768, 1024, 1280, 1920];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toHaveText("Skip to content");

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
});
