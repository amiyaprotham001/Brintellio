import axe from "axe-core";
import { expect, test } from "@playwright/test";

const routes = ["/", "/features", "/pricing", "/about", "/contact", "/privacy", "/terms"];
const viewports = [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }];

test("every public route reflows and every linked destination responds", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const destinations = new Set<string>();
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") runtimeErrors.push(message.text()); });

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      const response = await page.goto(route, { waitUntil: "domcontentloaded" });
      expect(response?.status(), `${route} at ${viewport.width}px`).toBe(200);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\S+/);
      if (route === "/privacy" || route === "/terms") await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      if (route === "/contact") await expect(page.getByRole("group", { name: "Local contact form preview" })).not.toHaveAttribute("disabled", "");
      expect(runtimeErrors, `${route} runtime errors`).toEqual([]);
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect(dimensions.scrollWidth, `${route} at ${viewport.width}px`).toBeLessThanOrEqual(dimensions.width + 1);
      const links = await page.locator("a[href]").evaluateAll((elements) => elements.map((element) => element.getAttribute("href")).filter((href): href is string => Boolean(href)));
      for (const href of links) {
        if (href.startsWith("#")) {
          await expect(page.locator(href)).toHaveCount(1);
          continue;
        }
        expect(href, `public link on ${route}`).toMatch(/^\/(?!\/)/);
        destinations.add(href);
      }
      await page.screenshot({ path: testInfo.outputPath(`${route.slice(1) || "home"}-light-${viewport.width}.png`), fullPage: true, caret: "initial" });
    }
  }

  for (const destination of destinations) {
    const url = new URL(destination, "http://127.0.0.1:3101");
    expect([...routes, "/login", "/register"]).toContain(url.pathname);
    const response = await page.request.get(`${url.pathname}${url.search}`);
    expect(response.status(), `linked destination ${destination}`).toBe(200);
  }
});

test("every public route is scanned in both themes", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => localStorage.setItem("theme", value), theme);
    for (const route of routes) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => {
        const result = await (window as unknown as { axe: typeof axe }).axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
        return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
      });
      expect(violations, `${route} in ${theme}`).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`${route.slice(1) || "home"}-${theme}-1440.png`), fullPage: true, caret: "initial" });
      for (const viewport of viewports.slice(0, 2)) {
        await page.setViewportSize(viewport);
        await page.reload({ waitUntil: "domcontentloaded" });
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
        const extraSpace = await page.evaluate(() => {
          const footer = document.querySelector("footer");
          return footer ? document.documentElement.scrollHeight - (footer.getBoundingClientRect().bottom + window.scrollY) : Number.POSITIVE_INFINITY;
        });
        expect(extraSpace, `${route} at ${viewport.width} in ${theme}`).toBeLessThanOrEqual(2);
        await page.screenshot({ path: testInfo.outputPath(`${route.slice(1) || "home"}-${theme}-${viewport.width}.png`), fullPage: true, caret: "initial" });
      }
    }
  }
});

test("public page actions navigate to their stated destinations", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize(viewports[2]);
  for (const route of routes) {
    await page.goto(route);
    const hrefs = await page.locator("main a[href]:visible").evaluateAll((elements) =>
      [...new Set(elements.map((element) => element.getAttribute("href")).filter((href): href is string => Boolean(href)))],
    );
    for (const href of hrefs) {
      await page.goto(route);
      await page.locator(`main a[href=${JSON.stringify(href)}]:visible`).first().click();
      await expect(page, `${route} action ${href}`).toHaveURL(new URL(href, "http://127.0.0.1:3101").href);
    }
  }
});

test("public actions and shared navigation use the intended destinations", async ({ page }) => {
  const actions = [
    { route: "/", label: "Explore the platform", href: "/features" },
    { route: "/", label: "Sign in", href: "/login?next=%2Fapp" },
    { route: "/", label: "Explore capabilities", href: "/features" },
    { route: "/", label: "Explore features", href: "/features" },
    { route: "/features", label: "Sign in to view Discover", href: "/login?next=%2Fapp%2Fdiscover" },
    { route: "/features", label: "Sign in to view Research", href: "/login?next=%2Fapp%2Fresearch" },
    { route: "/features", label: "Sign in to view Documents", href: "/login?next=%2Fapp%2Fdocuments" },
    { route: "/features", label: "Sign in to view Workspace", href: "/login?next=%2Fapp%2Fworkspace" },
    { route: "/features", label: "View pricing status", href: "/pricing" },
    { route: "/pricing", label: "Explore features", href: "/features" },
    { route: "/pricing", label: "View contact status", href: "/contact" },
    { route: "/about", label: "Explore the product direction", href: "/features" },
    { route: "/about", label: "View contact status", href: "/contact" },
    { route: "/contact", label: "About Brintellio", href: "/about" },
    { route: "/contact", label: "Privacy status", href: "/privacy" },
    { route: "/privacy", label: "Terms status", href: "/terms" },
    { route: "/privacy", label: "Contact status", href: "/contact" },
    { route: "/privacy", label: "About Brintellio", href: "/about" },
    { route: "/terms", label: "Privacy status", href: "/privacy" },
    { route: "/terms", label: "Contact status", href: "/contact" },
    { route: "/terms", label: "About Brintellio", href: "/about" },
  ];
  for (const route of routes) {
    await page.goto(route);
    for (const action of actions.filter((item) => item.route === route)) {
      await expect(page.locator("main").getByRole("link", { name: action.label, exact: true })).toHaveAttribute("href", action.href);
    }
  }
  await page.setViewportSize(viewports[2]);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  for (const [label, href] of [["Features", "/features"], ["Pricing", "/pricing"], ["About", "/about"]]) {
    await expect(navigation.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
  const header = page.locator("header");
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/login");
  await expect(header.getByRole("link", { name: "Registration status", exact: true })).toHaveAttribute("href", "/register");
  await expect(page.getByRole("link", { name: "Create account", exact: true })).toHaveCount(0);
  const footer = page.locator("footer");
  for (const [label, href] of [["Contact", "/contact"], ["Privacy status", "/privacy"], ["Terms status", "/terms"], ["Sign in", "/login"], ["Registration status", "/register"]]) {
    await expect(footer.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
});

test("account and legal links describe their actual availability", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeVisible();
  await expect(page.getByText("Approved terms and privacy policy wording is not published.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "terms status" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "privacy status" })).toHaveAttribute("href", "/privacy");
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Registration is closed" })).toBeVisible();

  for (const [label, title] of [["Privacy status", "Privacy policy unavailable."], ["Terms status", "Terms of service unavailable."]]) {
    await page.goto("/");
    await page.locator("footer").getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText(/not an effective policy or contract/)).toBeVisible();
  }
});

test("feature action retains its return path through mock sign-in", async ({ page }) => {
  await page.goto("/features");
  await page.getByRole("link", { name: "Sign in to view Research" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fresearch/);
  await page.getByRole("textbox", { name: "Email address" }).fill("responsive@example.test");
  await page.getByRole("textbox", { name: "Password" }).fill("p34-synthetic-only-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app\/research$/);
});

test("mobile navigation works on each public route", async ({ page }) => {
  await page.setViewportSize(viewports[0]);
  for (const route of routes) {
    await page.goto(route);
    const trigger = page.getByRole("button", { name: "Open navigation" });
    await trigger.click();
    const menu = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(menu).toBeVisible();
    if (["/features", "/pricing", "/about"].includes(route)) {
      await expect(menu.locator(`a[href=${JSON.stringify(route)}]`)).toHaveAttribute("aria-current", "page");
    }
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("mobile navigation closes on Escape outside the header and across breakpoints", async ({ page }) => {
  await page.setViewportSize(viewports[0]);
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await page.locator("#main-content").focus();
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.setViewportSize(viewports[2]);
  await page.setViewportSize(viewports[0]);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(/\/features$/);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("mobile navigation preserves focus for same-page links and resizing", async ({ page }) => {
  await page.setViewportSize(viewports[0]);
  await page.goto("/features");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();
  const mobile = page.getByRole("navigation", { name: "Mobile navigation" });
  await mobile.getByRole("link", { name: "Features" }).focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await mobile.getByRole("link", { name: "Pricing" }).focus();
  await page.setViewportSize(viewports[2]);
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Pricing" })).toBeFocused();
});

test("mobile navigation accepts keyboard and touch activation", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3101", viewport: viewports[0], isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const trigger = page.locator("#mobile-navigation-trigger");
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Features" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();

    await trigger.tap();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Features" }).tap();
    await expect(page).toHaveURL(/\/features$/);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  } finally {
    await context.close();
  }
});

test("contact validates locally without sending or reporting delivery", async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") runtimeErrors.push(message.text()); });
  await page.goto("/contact");
  await expect(page.getByRole("group", { name: "Local contact form preview" })).toBeEnabled();
  const requests: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") requests.push(`${request.method()} ${request.url()}`); });
  await page.getByRole("button", { name: "Validate details (not sent)" }).click();
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("textbox", { name: "Your name" }).fill("Avery Example");
  await page.getByRole("textbox", { name: "Email address" }).fill("avery@example.test");
  await page.getByRole("textbox", { name: "Subject" }).fill("Product question");
  await page.getByRole("textbox", { name: "Message" }).fill("I would like to ask about the product.");
  await page.getByRole("button", { name: "Validate details (not sent)" }).click();
  await expect(page.getByRole("status")).toContainText("Your message was not sent");
  expect(requests).toEqual([]);
  expect(runtimeErrors).toEqual([]);
});

test("contact preview cannot submit without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/contact");
  await expect(page.getByRole("status")).toContainText("Local validation requires JavaScript");
  await expect(page.getByRole("button", { name: "Validate details (not sent)" })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeDisabled();
  await context.close();
});

test("contact preview retains mixed Bengali and Latin text without sending", async ({ page }, testInfo) => {
  await page.setViewportSize(viewports[0]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/contact");
  const initialUrl = page.url();
  const requests: string[] = [];
  const consoleMessages: string[] = [];
  page.on("request", (request) => requests.push(`${request.url()} ${request.postData() ?? ""}`));
  page.on("console", (message) => consoleMessages.push(message.text()));
  await page.getByLabel("Your name").fill("নমুনা Tester");
  await page.getByLabel("Email address").fill("sample@example.test");
  await page.getByLabel("Subject").fill("বাংলা ও English");
  await page.getByLabel("Message").fill("বাংলা ও English টেক্সট পরীক্ষা।");
  await page.getByRole("button", { name: "Validate details (not sent)" }).click();
  await expect(page.getByLabel("Message")).toHaveValue("বাংলা ও English টেক্সট পরীক্ষা।");
  await expect(page.getByRole("status")).toContainText("Your message was not sent");
  expect(page.url()).toBe(initialUrl);
  for (const value of ["নমুনা Tester", "sample@example.test", "বাংলা ও English", "বাংলা ও English টেক্সট পরীক্ষা।"]) {
    for (const output of [...requests, ...consoleMessages, page.url()]) {
      expect(output).not.toContain(value);
      expect(output).not.toContain(encodeURIComponent(value));
      expect(output).not.toContain(new URLSearchParams({ value }).toString().slice(6));
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath("contact-mixed-script-375-light.png"), fullPage: true });
});
