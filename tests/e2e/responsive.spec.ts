import { expect, test } from "@playwright/test";

const viewports = [
  { name: "small mobile", width: 375, height: 812 },
  { name: "large mobile", width: 430, height: 932 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1366, height: 900 },
  { name: "wide desktop", width: 1920, height: 1080 },
];

test("public entry page remains usable across mobile through wide desktop", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document, `horizontal overflow at ${viewport.name}`).toBeLessThanOrEqual(dimensions.viewport);

    for (const path of ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email"]) {
      await page.goto(path);
      await expect(page.getByRole("main"), `${path} main at ${viewport.name}`).toBeVisible();
      const formLayout = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const undersized = Array.from(document.querySelectorAll<HTMLElement>("input:not([type='hidden']):not([type='button']):not([type='submit']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='range']), select, textarea"))
          .filter((element) => element.getClientRects().length && width <= 1023 && Number.parseFloat(getComputedStyle(element).fontSize) < 16)
          .map((element) => ({ tag: element.tagName, id: element.id, fontSize: getComputedStyle(element).fontSize }));
        return { width, document: document.documentElement.scrollWidth, undersized };
      });
      expect(formLayout.document, `${path} horizontal overflow at ${viewport.name}`).toBeLessThanOrEqual(formLayout.width + 1);
      expect(formLayout.undersized, `${path} mobile text controls at ${viewport.name}`).toEqual([]);
    }
  }

  await page.goto("/");
  await page.setViewportSize(viewports[0]);
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toHaveText("Skip to content");

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
});
