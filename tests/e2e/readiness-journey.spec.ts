import { expect, test } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

test("unverified Research and Verify submissions retain drafts and never POST", async ({ page }) => {
  await page.context().addCookies([{
    name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
  }]);
  const posts: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    if (route.request().method() === "POST") posts.push(route.request().url());
    await route.fulfill({ status: 503, json: { error: { code: "TEST_ONLY" } } });
  });
  for (const [path, label, action, notice] of [
    ["/app/research", "Research question", "Submit research", "Research submission is unavailable."],
    ["/app/verify", "Claim to verify", "Submit for verification", "Verification submission is unavailable."],
  ]) {
    await page.goto(path);
    const field = page.getByRole("textbox", { name: label });
    const draft = "A local synthetic draft that must not be sent.";
    const submit = page.getByRole("button", { name: action });
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAccessibleDescription(new RegExp(notice));
    await field.fill(draft);
    await submit.evaluate((button: HTMLButtonElement) => button.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await expect(field).toHaveValue(draft);
  }
  expect(posts).toEqual([]);
});

// All credentials and API responses in this journey are synthetic test data.
test("visitor reaches mock sign-in and research errors preserve the draft without claiming success", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setExtraHTTPHeaders({ "x-brintellio-test-task-fixture": "1" });
  const submissionKeys: (string | undefined)[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname === "/api/v1/research" && request.method() === "POST") {
      submissionKeys.push(request.headers()["idempotency-key"]);
      await route.fulfill({ status: submissionKeys.length === 1 ? 404 : 401, json: { error: { code: "TEST_ONLY" } } });
      return;
    }
    await route.fulfill({ status: 404, json: { error: { code: "TEST_ONLY" } } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("main").getByRole("link", { name: "Explore the platform" }).click();
  await expect(page).toHaveURL(/\/features$/);
  await page.getByRole("main").getByRole("link", { name: "Sign in to view Research" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fresearch/);
  await page.getByLabel("Email address").fill("responsive@example.test");
  await page.getByLabel("Password", { exact: true }).fill("p34-synthetic-only-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/research$/);

  const draft = "How did synthetic transit funding change over the last decade?";
  const question = page.getByRole("textbox", { name: "Research question" });
  await question.fill(draft);
  await page.getByRole("button", { name: "Submit research" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Research submission is not connected yet" })).toBeVisible();
  await expect(question).toHaveValue(draft);
  await expect(page.getByText("Research request accepted by the service.")).toHaveCount(0);

  await page.getByRole("button", { name: "Submit research" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your session could not be verified" })).toBeVisible();
  await expect(question).toHaveValue(draft);
  expect(submissionKeys).toHaveLength(2);
  expect(submissionKeys[0]).toBeTruthy();
  expect(submissionKeys[1]).toBe(submissionKeys[0]);
  await expect(page.getByText("Research request accepted by the service.")).toHaveCount(0);

  await page.goto("/app/documents", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Upload capabilities are not connected yet.")).toBeVisible();
  await expect(page.getByLabel("Choose one file or drag and drop here")).toBeDisabled();
  await page.goto("/app/developer", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Public API not available" })).toBeVisible();
  await expect(page.getByRole("button", { name: /create api key/i })).toHaveCount(0);
});
