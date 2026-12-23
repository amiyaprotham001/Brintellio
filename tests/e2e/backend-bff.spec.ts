import { expect, test } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

test("authenticated browser requests use the session BFF and forward only the verified bearer token", async ({ page }) => {
  await page.context().addCookies([{
    name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
  }]);
  await page.goto("/features", { waitUntil: "domcontentloaded" });

  const plans = await page.evaluate(async () => {
    const response = await fetch("/api/v1/billing/plans");
    return { status: response.status, body: await response.json() };
  });
  expect(plans).toEqual({ status: 200, body: { plans: [{ planId: "synthetic-pro" }] } });

  const workspace = await page.evaluate(async () => {
    const response = await fetch("/api/backend/v1/workspaces/personal");
    return { status: response.status, body: await response.json() };
  });
  expect(workspace).toMatchObject({
    status: 200,
    body: { data: { workspace: { name: "Authenticated BFF workspace", type: "personal" }, projects: [{ name: "BFF project" }] } },
  });

  const created = await page.evaluate(async () => {
    const response = await fetch("/api/backend/v1/workspaces/30000000-0000-4000-8000-000000000003/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Created through BFF", description: "Synthetic browser integration." }),
    });
    return { status: response.status, body: await response.json() };
  });
  expect(created).toMatchObject({
    status: 201,
    body: { data: { project: { name: "Created through BFF", description: "Synthetic browser integration." } } },
  });
});

test("authenticated browser SSE requests stream chunks and cancel the backend on disconnect", async ({ page }) => {
  await page.context().addCookies([{
    name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
  }]);
  await page.goto("/features", { waitUntil: "domcontentloaded" });

  const streamed = await page.evaluate(async () => {
    const response = await fetch("/api/backend/stream/v1/assistant/conversations/e2e-conversation/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        "Idempotency-Key": "70000000-0000-4000-8000-000000000007",
      },
      body: JSON.stringify({ content: "Stream a response", clientRequestId: "70000000-0000-4000-8000-000000000007" }),
    });
    const reader = response.body!.getReader();
    const first = await reader.read();
    await reader.cancel("browser closed stream");
    return { status: response.status, contentType: response.headers.get("content-type"), chunk: new TextDecoder().decode(first.value) };
  });
  expect(streamed).toMatchObject({ status: 200, contentType: "text/event-stream; charset=utf-8" });
  expect(streamed.chunk).toContain('"delta":"first chunk"');

  await expect.poll(async () => {
    const response = await fetch("http://127.0.0.1:3202/test/stream-cancellations");
    return (await response.json()).count;
  }).toBe(1);
});
