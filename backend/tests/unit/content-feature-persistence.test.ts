import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config.js";
import { SupabaseContentFeaturePersistence } from "../../src/content-feature-persistence.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const assetId = "30000000-0000-4000-8000-000000000003";
const workspaceId = "40000000-0000-4000-8000-000000000004";
const config = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_REST_TIMEOUT_MS: 5_000,
} as unknown as AppConfig;

describe("Supabase content feature persistence", () => {
  it("resolves only the authenticated owner's audio asset through RLS", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([{
        id: assetId, workspace_id: workspaceId, kind: "audio", privacy: "private", status: "ready",
      }]))
      .mockResolvedValueOnce(Response.json([{ duration_ms: 90_000 }]));
    const persistence = new SupabaseContentFeaturePersistence(config, fetcher);
    const result = await persistence.resolveOwnedAudioAsset(ownerId, "user-token", assetId);
    expect(result).toEqual({ workspaceId, kind: "audio", privacy: "private", status: "ready", durationSeconds: 90 });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain(`/rest/v1/storage_assets?select=id%2Cworkspace_id%2Ckind%2Cprivacy%2Cstatus&id=eq.${assetId}&owner_id=eq.${ownerId}&limit=1`);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer user-token");
    expect(new Headers(init?.headers).get("apikey")).toBe("public-anon-key");
    const [jobUrl, jobInit] = fetcher.mock.calls[1]!;
    expect(String(jobUrl)).toContain(`result_asset_id=eq.${assetId}`);
    expect(String(jobUrl)).toContain(`workspace_id=eq.${workspaceId}`);
    expect(new Headers(jobInit?.headers).get("authorization")).toBe("Bearer user-token");
  });

  it("upserts validated playback progress with owner and workspace scope", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    const persistence = new SupabaseContentFeaturePersistence(config, fetcher);
    await persistence.saveAudioProgress(ownerId, "user-token", assetId, workspaceId, {
      positionSeconds: 18,
      durationSeconds: 90,
      completed: false,
    });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain("on_conflict=owner_id%2Cworkspace_id%2Casset_id");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      owner_id: ownerId,
      workspace_id: workspaceId,
      asset_id: assetId,
      position_seconds: 18,
      duration_seconds: 90,
      completed: false,
    });
    expect(new Headers(init?.headers).get("prefer")).toBe("resolution=merge-duplicates,return=minimal");
  });

  it("returns persisted alerts without advertising absent scheduling or delivery", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([{ id: workspaceId }]))
      .mockResolvedValueOnce(Response.json([{
        id: assetId,
        owner_id: ownerId,
        workspace_id: workspaceId,
        name: "Transit",
        topic: "Transit",
        keywords: [],
        source_ids: [],
        schedule_id: null,
        time_zone: null,
        status: "paused",
        next_run_at: null,
        updated_at: "2026-12-19T12:00:00.000Z",
      }]))
      .mockResolvedValueOnce(Response.json([{ id: "50000000-0000-4000-8000-000000000005", alert_id: assetId, message: "Paused", occurred_at: "2026-12-19T11:00:00.000Z" }]));
    const persistence = new SupabaseContentFeaturePersistence(config, fetcher);
    const result = await persistence.listAlerts(ownerId, "user-token") as { data: { alerts: unknown[]; capabilities: Record<string, unknown>; preferences: unknown[] } };
    expect(result.data.alerts).toEqual([expect.objectContaining({
      id: assetId,
      status: "paused",
      history: [{ id: "50000000-0000-4000-8000-000000000005", occurredAt: "2026-12-19T11:00:00.000Z", message: "Paused" }],
      actions: { edit: true, pause: false, resume: false, delete: true },
    })]);
    expect(result.data.capabilities).toMatchObject({ create: true, scheduler: false, delivery: false, history: false, configurationOnly: true });
    expect(result.data.preferences).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    for (const [, init] of fetcher.mock.calls) expect(new Headers(init?.headers).get("authorization")).toBe("Bearer user-token");
  });

  it("rejects service errors instead of treating failed reads as empty results", async () => {
    const persistence = new SupabaseContentFeaturePersistence(config, vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 })));
    await expect(persistence.listAlerts(ownerId, "user-token")).rejects.toThrow("CONTENT_FEATURE_READ_FAILED");
  });

  it("persists alert configuration as paused and scopes every mutation to the owner workspace", async () => {
    const alert = {
      id: assetId, owner_id: ownerId, workspace_id: workspaceId, name: "Transit", topic: "Transit", keywords: ["rail"], source_ids: [],
      schedule_id: null, time_zone: null, status: "paused", next_run_at: null, updated_at: "2026-12-19T12:00:00.000Z",
    };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([{ id: workspaceId }]))
      .mockResolvedValueOnce(Response.json([alert]))
      .mockResolvedValueOnce(Response.json([{ id: workspaceId }]))
      .mockResolvedValueOnce(Response.json([{ ...alert, name: "Rail watch" }]))
      .mockResolvedValueOnce(Response.json([{ id: workspaceId }]))
      .mockResolvedValueOnce(Response.json([{ id: assetId }]));
    const persistence = new SupabaseContentFeaturePersistence(config, fetcher);

    const created = await persistence.createAlert(ownerId, "user-token", { name: "Transit", topic: "Transit", keywords: ["rail"] });
    expect(created).toMatchObject({ id: assetId, status: "paused", scheduleId: null, actions: { edit: true, pause: false, resume: false, delete: true } });
    const [, createInit] = fetcher.mock.calls[1]!;
    expect(createInit?.method).toBe("POST");
    expect(JSON.parse(String(createInit?.body))).toMatchObject({ owner_id: ownerId, workspace_id: workspaceId, status: "paused", schedule_id: null });

    const updated = await persistence.updateAlert(ownerId, "user-token", assetId, { name: "Rail watch" });
    expect(updated).toMatchObject({ id: assetId, name: "Rail watch", status: "paused" });
    const [updateUrl, updateInit] = fetcher.mock.calls[3]!;
    expect(String(updateUrl)).toContain(`owner_id=eq.${ownerId}`);
    expect(String(updateUrl)).toContain(`workspace_id=eq.${workspaceId}`);
    expect(String(updateUrl)).toContain("status=eq.paused");
    expect(updateInit?.method).toBe("PATCH");

    expect(await persistence.removeAlert(ownerId, "user-token", assetId)).toBe(true);
    const [deleteUrl, deleteInit] = fetcher.mock.calls[5]!;
    expect(String(deleteUrl)).toContain(`owner_id=eq.${ownerId}`);
    expect(deleteInit?.method).toBe("DELETE");
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  it("refuses activation and unconfigured alert filters", async () => {
    const persistence = new SupabaseContentFeaturePersistence(config, vi.fn<typeof fetch>());
    await expect(persistence.createAlert(ownerId, "user-token", { name: "Transit", scheduleId: "daily" })).rejects.toThrow("ALERT_FILTER_UNAVAILABLE");
    await expect(persistence.updateAlert(ownerId, "user-token", assetId, { status: "active" })).rejects.toThrow("ALERT_SCHEDULER_UNAVAILABLE");
  });
});
