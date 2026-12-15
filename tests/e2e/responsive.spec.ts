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

test("smooth in-page anchors respect reduced motion without warning on router navigation", async ({ page }) => {
  const scrollWarnings: string[] = [];
  page.on("console", (message) => {
    if (/Detected `scroll-behavior: smooth`/.test(message.text())) scrollWarnings.push(message.text());
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-scroll-behavior", "smooth");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("smooth");

  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "#motion-test-target";
    link.textContent = "Anchor motion test";
    Object.assign(link.style, { position: "fixed", top: "8px", left: "8px", zIndex: "9999", background: "white", padding: "8px" });
    const target = document.createElement("div");
    target.id = "motion-test-target";
    target.style.height = "2000px";
    document.body.append(link, target);
  });
  await page.getByRole("link", { name: "Anchor motion test" }).click();
  await expect(page).toHaveURL(/#motion-test-target$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(/\/features$/);
  expect(scrollWarnings).toEqual([]);

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
});
