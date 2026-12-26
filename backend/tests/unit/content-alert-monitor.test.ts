import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config.js";
import { alertMatches, SupabaseContentAlertMonitor } from "../../src/content-alert-monitor.js";
import { nextAlertRunAt } from "../../src/content-feature-persistence.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const alertId = "30000000-0000-4000-8000-000000000003";
const articleId = "40000000-0000-4000-8000-000000000004";
const sourceId = "50000000-0000-4000-8000-000000000005";
const historyId = "60000000-0000-4000-8000-000000000006";

const baseConfig = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-test-key",
  SUPABASE_REST_TIMEOUT_MS: 5_000,
  ALERT_EMAIL_ENABLED: false,
} as unknown as AppConfig;

describe("alert matching and scheduling", () => {
  it("matches topics against linked tags and keywords against article text", () => {
    const article = { title: "Council approves new route", excerpt: "A regional transit change.", canonical_url: "https://news.example.test/story", id: articleId, source_id: sourceId, retrieved_at: "2026-12-25T16:00:00Z", expires_at: "2027-01-01T00:00:00Z" };
    expect(alertMatches({ topic: "public transport", keywords: [] }, article, ["Public Transport"])).toBe(true);
    expect(alertMatches({ topic: null, keywords: ["council"] }, article, [])).toBe(true);
    expect(alertMatches({ topic: "climate", keywords: ["election"] }, article, [])).toBe(false);
  });

  it("calculates interval schedules and daily local time across time zones", () => {
    const from = new Date("2026-12-25T16:00:00.000Z");
    expect(nextAlertRunAt("15m", "UTC", from)).toBe("2026-12-25T16:15:00.000Z");
    expect(nextAlertRunAt("daily", "America/Los_Angeles", from)).toBe("2026-12-25T17:00:00.000Z");
    expect(() => nextAlertRunAt("daily", "Not/AZone", from)).toThrow("ALERT_TIME_ZONE_INVALID");
  });

  it("evaluates new eligible articles, writes de-duplicated history, and advances the schedule", async () => {
    const alert = {
      id: alertId, owner_id: ownerId, workspace_id: workspaceId, name: "Transit watch", topic: "public transport", keywords: ["rail"],
      source_ids: [sourceId], schedule_id: "15m", time_zone: "UTC", last_evaluated_at: "2026-12-25T15:00:00.000Z",
    };
    const article = { id: articleId, source_id: sourceId, title: "Council approves new route", canonical_url: "https://news.example.test/story", excerpt: null, retrieved_at: "2026-12-25T16:00:00.000Z", expires_at: "2027-01-01T00:00:00.000Z" };
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("rpc/prune_expired_content_alert_history")) return Response.json(0);
      if (url.includes("rpc/claim_due_content_alerts")) return Response.json([alert]);
      if (url.includes("/content_articles?")) return Response.json([article]);
      if (url.includes("/content_sources?")) return Response.json([{ id: sourceId, name: "City Desk", enabled: true, license_review_status: "approved", license_id: "cc-by", license_url: null, attribution: "City Desk", rights_verified_at: "2026-12-25T00:00:00.000Z" }]);
      if (url.includes("/content_article_topics?")) return Response.json([{ article_id: articleId, content_topics: { name: "Public Transport", slug: "public-transport" } }]);
      if (url.includes("rpc/record_content_alert_match")) return Response.json([{ id: historyId, alert_id: alertId, owner_id: ownerId, workspace_id: workspaceId, article_title: article.title, article_url: article.canonical_url }]);
      if (url.includes("rpc/finish_content_alert_run")) return Response.json(true);
      if (url.includes("rpc/release_content_alert_run")) return Response.json(true);
      throw new Error(`Unexpected alert monitor request ${init?.method ?? "GET"} ${url}`);
    });
    const monitor = new SupabaseContentAlertMonitor(baseConfig, fetcher, () => new Date("2026-12-25T16:01:00.000Z"));
    await expect(monitor.runOnce(new AbortController().signal)).resolves.toBe(1);
    const historyCall = fetcher.mock.calls.find(([url]) => String(url).includes("rpc/record_content_alert_match"));
    expect(JSON.parse(String(historyCall?.[1]?.body))).toMatchObject({ p_alert_id: alertId, p_article_id: articleId });
    const finishCall = fetcher.mock.calls.find(([url]) => String(url).includes("rpc/finish_content_alert_run"));
    expect(JSON.parse(String(finishCall?.[1]?.body))).toMatchObject({ p_alert_id: alertId, p_last_evaluated_at: "2026-12-25T16:01:00.000Z", p_next_run_at: "2026-12-25T16:16:00.000Z" });
  });

  it("retries an opted-in email from the outbox using the authenticated user's address", async () => {
    const delivery = { id: "71000000-0000-4000-8000-000000000007", history_id: historyId, owner_id: ownerId, workspace_id: workspaceId, attempts: 0 };
    const emailConfig = { ...baseConfig, ALERT_EMAIL_ENABLED: true, RESEND_API_KEY: "server-only-resend-key-value", ALERT_EMAIL_FROM: "alerts@example.test" } as AppConfig;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("rpc/prune_expired_content_alert_history")) return Response.json(0);
      if (url.includes("rpc/claim_due_content_alerts")) return Response.json([]);
      if (url.includes("/content_alert_deliveries?") && init?.method === "PATCH") return new Response(null, { status: 204 });
      if (url.includes("/content_alert_deliveries?")) return Response.json([delivery]);
      if (url.includes("/content_alert_history?")) return Response.json([{ id: historyId, alert_id: alertId, owner_id: ownerId, workspace_id: workspaceId, article_title: "Transit update", article_url: "https://news.example.test/story" }]);
      if (url.includes("/content_alerts?")) return Response.json([{ id: alertId, name: "Transit watch" }]);
      if (url.includes("/content_alert_preferences?")) return Response.json([{ enabled: true }]);
      if (url.includes("/auth/v1/admin/users/")) return Response.json({ email: "reader@example.test" });
      if (url === "https://api.resend.com/emails") return Response.json({ id: "mail-id" });
      throw new Error(`Unexpected email delivery request ${init?.method ?? "GET"} ${url}`);
    });
    const monitor = new SupabaseContentAlertMonitor(emailConfig, fetcher);
    await expect(monitor.runOnce(new AbortController().signal)).resolves.toBe(0);
    const emailCall = fetcher.mock.calls.find(([url]) => String(url) === "https://api.resend.com/emails");
    expect(JSON.parse(String(emailCall?.[1]?.body))).toMatchObject({ from: "alerts@example.test", to: ["reader@example.test"], subject: "Alert: Transit watch", text: expect.stringContaining("https://news.example.test/story") });
    expect(new Headers(emailCall?.[1]?.headers).get("idempotency-key")).toBe(`alert-${historyId}-email`);
  });
});
