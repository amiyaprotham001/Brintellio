import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { AlertCreateInput, AlertPatchInput, AudioProgress, ContentFeaturePersistence, OwnedAudioAsset } from "./content-feature-routes.js";

const uuid = z.string().uuid();
const audioAssetRow = z.object({
  id: uuid,
  workspace_id: uuid,
  kind: z.string(),
  privacy: z.string(),
  status: z.string(),
}).passthrough();
const audioJobRow = z.object({ duration_ms: z.number().int().nonnegative().nullable() }).strict();
const audioLibraryJobRow = z.object({
  id: uuid, task: z.enum(["text_to_speech", "speech_to_text", "audio_briefing", "audio_summary", "podcast_generation"]),
  source_asset_ids: z.array(uuid), result_asset_id: uuid, duration_ms: z.number().int().nonnegative().nullable(),
  transcript_id: uuid.nullable(), title: z.string().nullable(), resource_type: z.enum(["article", "document", "research", "topic"]).nullable(),
  resource_id: uuid.nullable(), resource_title: z.string().nullable(), created_at: z.string(),
}).strict();
const libraryAssetRow = z.object({ id: uuid, workspace_id: uuid, bucket: z.string(), object_key: z.string(), original_filename: z.string(), kind: z.string(), privacy: z.string(), status: z.string() }).strict();
const progressRow = z.object({ asset_id: uuid, position_seconds: z.number(), duration_seconds: z.number().nullable(), completed: z.boolean(), last_played_at: z.string() }).strict();
const transcriptTextRow = z.object({ id: uuid, transcript_text: z.string() }).strict();
const workspaceRow = z.object({ id: uuid }).strict();
const alertRow = z.object({
  id: uuid,
  owner_id: uuid,
  workspace_id: uuid,
  name: z.string(),
  topic: z.string().nullable(),
  keywords: z.array(z.string()),
  source_ids: z.array(z.string()),
  schedule_id: z.string().nullable(),
  time_zone: z.string().nullable(),
  status: z.enum(["active", "paused", "pending", "failed", "disabled"]),
  next_run_at: z.string().nullable(),
  updated_at: z.string(),
}).strict();
const historyRow = z.object({ id: uuid, alert_id: uuid, message: z.string(), occurred_at: z.string() }).strict();
const alertSelect = "id,owner_id,workspace_id,name,topic,keywords,source_ids,schedule_id,time_zone,status,next_run_at,updated_at";
const alertSchedules = [
  { id: "15m", label: "Every 15 minutes" },
  { id: "hourly", label: "Hourly" },
  { id: "6h", label: "Every 6 hours" },
  { id: "daily", label: "Daily at 09:00 local time" },
];

function alertItem(row: z.infer<typeof alertRow>, schedulerAvailable: boolean) {
  const paused = row.status === "paused";
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    topic: row.topic,
    keywords: row.keywords,
    sourceIds: row.source_ids,
    scheduleId: row.schedule_id,
    timeZone: row.time_zone,
    nextRunAt: row.next_run_at,
    actions: { edit: true, pause: row.status === "active", resume: paused && schedulerAvailable && Boolean(row.schedule_id), delete: true },
    history: [],
  };
}

export class SupabaseContentFeaturePersistence implements ContentFeaturePersistence {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) throw new Error("CONTENT_FEATURE_DATABASE_NOT_CONFIGURED");
  }

  async resolveOwnedAudioAsset(actorId: string, accessToken: string, assetId: string): Promise<OwnedAudioAsset | null> {
    if (!uuid.safeParse(actorId).success || !uuid.safeParse(assetId).success || !accessToken) return null;
    const rows = await this.table("storage_assets", accessToken, {
      select: "id,workspace_id,kind,privacy,status",
      id: `eq.${assetId}`,
      owner_id: `eq.${actorId}`,
      limit: "1",
    });
    const result = z.array(audioAssetRow).safeParse(rows);
    const row = result.success ? result.data[0] : undefined;
    if (!row) return null;
    const audioJobs = await this.table("audio_processing_jobs", accessToken, {
      select: "duration_ms",
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${row.workspace_id}`,
      result_asset_id: `eq.${assetId}`,
      status: "eq.succeeded",
      order: "updated_at.desc,id.desc",
      limit: "1",
    });
    const parsedJobs = z.array(audioJobRow).safeParse(audioJobs);
    if (!parsedJobs.success) throw new Error("AUDIO_JOB_RESPONSE_INVALID");
    const durationMs = parsedJobs.data[0]?.duration_ms;
    return { workspaceId: row.workspace_id, kind: row.kind, privacy: row.privacy, status: row.status, durationSeconds: durationMs == null ? null : durationMs / 1000 };
  }

  async saveAudioProgress(actorId: string, accessToken: string, assetId: string, workspaceId: string, progress: AudioProgress): Promise<void> {
    if (![actorId, assetId, workspaceId].every((value) => uuid.safeParse(value).success) || !accessToken) throw new Error("AUDIO_PROGRESS_FORBIDDEN");
    const now = new Date().toISOString();
    const response = await this.request("audio_playback_progress", accessToken, {
      method: "POST",
      query: { on_conflict: "owner_id,workspace_id,asset_id" },
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: {
        owner_id: actorId,
        workspace_id: workspaceId,
        asset_id: assetId,
        position_seconds: progress.completed && progress.durationSeconds !== null ? progress.durationSeconds : progress.positionSeconds,
        duration_seconds: progress.durationSeconds,
        completed: progress.completed,
        last_played_at: now,
        updated_at: now,
      },
    });
    if (!response.ok) throw new Error("AUDIO_PROGRESS_SAVE_FAILED");
  }

  async listAudioLibrary(actorId: string, accessToken: string, query: Record<string, string>): Promise<unknown> {
    if (!uuid.safeParse(actorId).success || !accessToken) throw new Error("AUDIO_LIBRARY_FORBIDDEN");
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const jobRows = await this.table("audio_processing_jobs", accessToken, {
      select: "id,task,source_asset_ids,result_asset_id,duration_ms,transcript_id,title,resource_type,resource_id,resource_title,created_at",
      owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, status: "eq.succeeded", result_asset_id: "not.is.null",
      order: "created_at.desc,id.desc", limit: "500",
    });
    const parsedJobs = z.array(audioLibraryJobRow).safeParse(jobRows);
    if (!parsedJobs.success) throw new Error("AUDIO_LIBRARY_JOBS_INVALID");
    const resultIds = [...new Set(parsedJobs.data.map(({ result_asset_id }) => result_asset_id))];
    const assetRows = resultIds.length ? await this.table("storage_assets", accessToken, {
      select: "id,workspace_id,bucket,object_key,original_filename,kind,privacy,status", owner_id: `eq.${actorId}`,
      workspace_id: `eq.${workspaceId}`, id: `in.(${resultIds.join(",")})`, limit: String(resultIds.length),
    }) : [];
    const parsedAssets = z.array(libraryAssetRow).safeParse(assetRows);
    if (!parsedAssets.success) throw new Error("AUDIO_LIBRARY_ASSETS_INVALID");
    const assets = new Map(parsedAssets.data.filter((asset) => asset.kind === "audio" && asset.privacy === "private" && asset.status === "ready").map((asset) => [asset.id, asset]));
    const sourceIds = [...new Set(parsedJobs.data.flatMap(({ source_asset_ids }) => source_asset_ids))];
    const sourceRows = sourceIds.length ? await this.table("storage_assets", accessToken, {
      select: "id,workspace_id,original_filename,kind,status", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`,
      id: `in.(${sourceIds.join(",")})`, limit: String(sourceIds.length),
    }) : [];
    const sourceAssets = z.array(z.object({ id: uuid, workspace_id: uuid, original_filename: z.string(), kind: z.string(), status: z.string() }).strict()).safeParse(sourceRows);
    if (!sourceAssets.success) throw new Error("AUDIO_LIBRARY_SOURCES_INVALID");
    const sources = new Map(sourceAssets.data.filter((asset) => asset.status === "ready").map((asset) => [asset.id, asset]));
    const progressRows = resultIds.length ? await this.table("audio_playback_progress", accessToken, {
      select: "asset_id,position_seconds,duration_seconds,completed,last_played_at", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`,
      asset_id: `in.(${resultIds.join(",")})`, limit: String(resultIds.length),
    }) : [];
    const parsedProgress = z.array(progressRow).safeParse(progressRows);
    if (!parsedProgress.success) throw new Error("AUDIO_LIBRARY_PROGRESS_INVALID");
    const progress = new Map(parsedProgress.data.map((item) => [item.asset_id, item]));
    const transcriptIds = [...new Set(parsedJobs.data.flatMap(({ transcript_id }) => transcript_id ? [transcript_id] : []))];
    const transcriptRows = transcriptIds.length ? await this.table("audio_transcripts", accessToken, {
      select: "id,transcript_text", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`,
      id: `in.(${transcriptIds.join(",")})`, limit: String(transcriptIds.length),
    }) : [];
    const parsedTranscripts = z.array(transcriptTextRow).safeParse(transcriptRows);
    if (!parsedTranscripts.success) throw new Error("AUDIO_LIBRARY_TRANSCRIPTS_INVALID");
    const transcripts = new Map(parsedTranscripts.data.map(({ id, transcript_text }) => [id, transcript_text]));
    let items = parsedJobs.data.flatMap((job) => {
      const asset = assets.get(job.result_asset_id);
      if (!asset) return [];
      const sourceId = job.source_asset_ids.find((id) => sources.has(id));
      const source = sourceId ? sources.get(sourceId) : undefined;
      const resourceType = job.resource_type ?? (source?.kind === "document" ? "document" : "generated");
      const resourceId = job.resource_id ?? source?.id ?? job.id;
      const resourceTitle = job.resource_title ?? source?.original_filename ?? "Generated audio";
      const playback = progress.get(asset.id);
      return [{ job, asset, source, resourceType, resourceId, resourceTitle, playback }];
    });
    if (query.q) {
      const needle = query.q.toLocaleLowerCase();
      items = items.filter(({ job, asset, resourceTitle }) => `${job.title ?? asset.original_filename} ${resourceTitle} ${job.task}`.toLocaleLowerCase().includes(needle));
    }
    const offset = parseLibraryCursor(query.cursor);
    const pageItems = items.slice(offset, offset + 20);
    const mapped = await Promise.all(pageItems.map(async ({ job, asset, source, resourceType, resourceId, resourceTitle, playback }) => ({
      id: asset.id, status: "ready", title: job.title ?? `${job.task.replaceAll("_", " ")} · ${source?.original_filename ?? "Audio"}`,
      audioUrl: await this.createSignedAudioUrl(accessToken, asset.bucket, asset.object_key),
      resource: { type: resourceType, id: resourceId, title: resourceTitle },
      durationSeconds: job.duration_ms === null ? null : job.duration_ms / 1000,
      positionSeconds: playback && !playback.completed ? playback.position_seconds : 0,
      lastPlayedAt: playback?.last_played_at ?? null,
      transcript: job.transcript_id ? transcripts.get(job.transcript_id) ?? null : null,
      playbackRates: [1], actions: { queue: false },
    })));
    const recent = items.filter(({ playback }) => playback).sort((left, right) => Date.parse(right.playback!.last_played_at) - Date.parse(left.playback!.last_played_at)).slice(0, 20);
    const continuation = recent.filter(({ playback }) => playback && !playback.completed && playback.position_seconds > 0
      && (playback.duration_seconds === null || playback.position_seconds < playback.duration_seconds));
    const mappedById = new Map(mapped.map((item) => [item.id, item]));
    const mapHistory = async (entries: typeof continuation) => Promise.all(entries.map(async ({ job, asset, source, resourceType, resourceId, resourceTitle, playback }) => {
      const listed = mappedById.get(asset.id);
      if (listed) return { ...listed, positionSeconds: playback!.position_seconds, lastPlayedAt: playback!.last_played_at };
      return {
        id: asset.id, status: "ready", title: job.title ?? `${job.task.replaceAll("_", " ")} · ${source?.original_filename ?? "Audio"}`,
        audioUrl: await this.createSignedAudioUrl(accessToken, asset.bucket, asset.object_key), resource: { type: resourceType, id: resourceId, title: resourceTitle },
        durationSeconds: job.duration_ms === null ? null : job.duration_ms / 1000, positionSeconds: playback!.position_seconds,
        lastPlayedAt: playback!.last_played_at, transcript: job.transcript_id ? transcripts.get(job.transcript_id) ?? null : null,
        playbackRates: [1], actions: { queue: false },
      };
    }));
    return { data: { items: mapped, recentlyPlayed: await mapHistory(recent), continueListening: await mapHistory(continuation),
      capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: items.length > offset + pageItems.length ? makeLibraryCursor(offset + pageItems.length) : null } };
  }

  async listAlerts(actorId: string, accessToken: string): Promise<unknown> {
    if (!uuid.safeParse(actorId).success || !accessToken) throw new Error("ALERT_READ_FORBIDDEN");
    const workspaceId = await this.workspaceId(actorId, accessToken);

    const rows = await this.table("content_alerts", accessToken, {
      select: alertSelect,
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${workspaceId}`,
      order: "updated_at.desc,id.desc",
      limit: "200",
    });
    const parsed = z.array(alertRow).safeParse(rows);
    if (!parsed.success) throw new Error("ALERT_RESPONSE_INVALID");
    const ids = parsed.data.map(({ id }) => id);
    const history = ids.length ? await this.table("content_alert_history", accessToken, {
      select: "id,alert_id,message,occurred_at",
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${workspaceId}`,
      alert_id: `in.(${ids.join(",")})`,
      order: "occurred_at.desc,id.desc",
      limit: "1000",
    }) : [];
    const events = z.array(historyRow).safeParse(history);
    if (!events.success) throw new Error("ALERT_HISTORY_INVALID");
    const byAlert = new Map<string, Array<{ id: string; occurredAt: string; message: string }>>();
    for (const event of events.data) {
      const list = byAlert.get(event.alert_id) ?? [];
      if (list.length < 50) list.push({ id: event.id, occurredAt: event.occurred_at, message: event.message });
      byAlert.set(event.alert_id, list);
    }
    const monitoringEnabled = this.config.ALERT_MONITORING_ENABLED === true;
    const preferences = await this.listAlertPreferences(actorId, accessToken, workspaceId) as { data: { preferences: unknown[] } };
    const sourceFilters = monitoringEnabled ? await this.alertSourceFilters() : [];
    return {
      data: {
        alerts: parsed.data.map((alert) => ({ ...alertItem(alert, monitoringEnabled), history: byAlert.get(alert.id) ?? [] })),
        capabilities: {
          create: true,
          topic: true,
          keywords: true,
          sourceFilters,
          schedules: monitoringEnabled ? alertSchedules : [],
          history: true,
          notificationPreferences: true,
          scheduler: monitoringEnabled,
          delivery: monitoringEnabled,
          configurationOnly: !monitoringEnabled,
        },
        preferences: preferences.data.preferences,
      },
    };
  }

  async createAlert(actorId: string, accessToken: string, input: AlertCreateInput): Promise<unknown> {
    this.assertUnsupportedAlertFilters(input);
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const sourceIds = await this.validateAlertSources(input.sourceIds ?? []);
    const active = this.config.ALERT_MONITORING_ENABLED === true && Boolean(input.scheduleId);
    const timeZone = active ? validateTimeZone(input.timeZone ?? "UTC") : null;
    const now = new Date();
    const result = await this.writeAlert(accessToken, {
      method: "POST",
      query: { select: alertSelect },
      headers: { prefer: "return=representation" },
      body: {
        owner_id: actorId,
        workspace_id: workspaceId,
        name: input.name,
        topic: input.topic ?? null,
        keywords: input.keywords ?? [],
        source_ids: sourceIds,
        schedule_id: active ? input.scheduleId : null,
        time_zone: timeZone,
        status: active ? "active" : "paused",
        last_evaluated_at: active ? now.toISOString() : null,
        next_run_at: active ? now.toISOString() : null,
      },
    });
    return alertItem(result, this.config.ALERT_MONITORING_ENABLED === true);
  }

  async updateAlert(actorId: string, accessToken: string, alertId: string, input: AlertPatchInput): Promise<unknown | null> {
    this.assertUnsupportedAlertFilters(input);
    if ((input.status === "active" || input.scheduleId !== undefined) && this.config.ALERT_MONITORING_ENABLED !== true) throw new Error("ALERT_SCHEDULER_UNAVAILABLE");
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.name !== undefined) body.name = input.name;
    if (input.topic !== undefined) body.topic = input.topic;
    if (input.keywords !== undefined) body.keywords = input.keywords;
    if (input.sourceIds !== undefined) body.source_ids = await this.validateAlertSources(input.sourceIds);
    if (input.scheduleId !== undefined) {
      if (!alertSchedules.some(({ id }) => id === input.scheduleId)) throw new Error("ALERT_FILTER_UNAVAILABLE");
      body.schedule_id = input.scheduleId;
    }
    if (input.timeZone !== undefined) body.time_zone = validateTimeZone(input.timeZone);
    if (input.status === "active" || input.scheduleId !== undefined) {
      const current = await this.table("content_alerts", accessToken, { select: alertSelect, id: `eq.${alertId}`, owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, limit: "1" });
      const existing = z.array(alertRow).safeParse(current).success ? (current as z.infer<typeof alertRow>[])[0] : undefined;
      const scheduleId = input.scheduleId ?? existing?.schedule_id;
      if (!scheduleId || !alertSchedules.some(({ id }) => id === scheduleId)) throw new Error("ALERT_FILTER_UNAVAILABLE");
      const timeZone = validateTimeZone(input.timeZone ?? existing?.time_zone ?? "UTC");
      const now = new Date();
      body.status = "active";
      body.schedule_id = scheduleId;
      body.time_zone = timeZone;
      body.next_run_at = now.toISOString();
      body.last_evaluated_at = now.toISOString();
    }
    if (input.status === "paused") {
      body.status = "paused";
      body.next_run_at = null;
      body.lease_owner = null;
      body.lease_expires_at = null;
    }
    const response = await this.request("content_alerts", accessToken, {
      method: "PATCH",
      query: { select: alertSelect, id: `eq.${alertId}`, owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}` },
      headers: { prefer: "return=representation" },
      body,
    });
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(alertRow).safeParse(await response.json().catch(() => null));
    if (!result.success) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data[0] ? alertItem(result.data[0], this.config.ALERT_MONITORING_ENABLED === true) : null;
  }

  async removeAlert(actorId: string, accessToken: string, alertId: string): Promise<boolean> {
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const response = await this.request("content_alerts", accessToken, {
      method: "DELETE",
      query: { select: "id", id: `eq.${alertId}`, owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}` },
      headers: { prefer: "return=representation" },
    });
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(z.object({ id: uuid }).strict()).safeParse(await response.json().catch(() => null));
    if (!result.success) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data.length === 1;
  }

  async listAlertPreferences(actorId: string, accessToken: string, ownedWorkspaceId?: string): Promise<unknown> {
    const workspaceId = ownedWorkspaceId ?? await this.workspaceId(actorId, accessToken);
    const rows = await this.table("content_alert_preferences", accessToken, { select: "channel,enabled", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}` });
    const parsed = z.array(z.object({ channel: z.enum(["inApp", "email"]), enabled: z.boolean() }).strict()).safeParse(rows);
    if (!parsed.success) throw new Error("ALERT_PREFERENCES_INVALID");
    const stored = new Map(parsed.data.map(({ channel, enabled }) => [channel, enabled]));
    const preferences = [
      { id: "inApp", label: "In-app notifications", enabled: stored.get("inApp") ?? true, editable: this.config.ALERT_MONITORING_ENABLED === true },
      ...(this.config.ALERT_EMAIL_ENABLED === true ? [{ id: "email", label: "Email notifications", enabled: stored.get("email") ?? false, editable: true }] : []),
    ];
    return { data: { preferences } };
  }

  async updateAlertPreferences(actorId: string, accessToken: string, preferences: Array<{ id: string; enabled: boolean }>): Promise<unknown> {
    if (this.config.ALERT_MONITORING_ENABLED !== true) throw new Error("ALERT_SCHEDULER_UNAVAILABLE");
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const allowed = new Set(["inApp", ...(this.config.ALERT_EMAIL_ENABLED === true ? ["email"] : [])]);
    if (preferences.some(({ id }) => !allowed.has(id))) throw new Error("ALERT_FILTER_UNAVAILABLE");
    const response = await this.request("content_alert_preferences", accessToken, {
      method: "POST",
      query: { on_conflict: "owner_id,workspace_id,channel" },
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: preferences.map(({ id, enabled }) => ({ owner_id: actorId, workspace_id: workspaceId, channel: id, enabled, updated_at: new Date().toISOString() })),
    });
    if (!response.ok) throw new Error("ALERT_PREFERENCES_WRITE_FAILED");
    return this.listAlertPreferences(actorId, accessToken);
  }

  private async alertSourceFilters() {
    if (!this.config.SUPABASE_SERVICE_ROLE_KEY) return [];
    const url = new URL("/rest/v1/content_sources", this.config.SUPABASE_URL);
    url.searchParams.set("select", "id,name,license_id,license_url,attribution,rights_verified_at");
    url.searchParams.set("enabled", "eq.true");
    url.searchParams.set("license_review_status", "eq.approved");
    url.searchParams.set("order", "name.asc,id.asc");
    url.searchParams.set("limit", "200");
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY;
    const response = await this.fetcher(url, { headers: { apikey: key, authorization: `Bearer ${key}`, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
    if (!response.ok) throw new Error("ALERT_SOURCE_READ_FAILED");
    const parsed = z.array(z.object({ id: uuid, name: z.string().min(1), license_id: z.string().nullable(), license_url: z.string().nullable(), attribution: z.string(), rights_verified_at: z.string() }).strict()).safeParse(await response.json());
    if (!parsed.success) throw new Error("ALERT_SOURCE_RESPONSE_INVALID");
    const currentRights = Date.now() - 90 * 24 * 60 * 60_000;
    return parsed.data.filter((source) => source.attribution.trim() && (source.license_id || source.license_url) && Date.parse(source.rights_verified_at) >= currentRights)
      .map(({ id, name }) => ({ id, label: name }));
  }

  private async validateAlertSources(sourceIds: string[]) {
    if (!sourceIds.length) return [];
    if (this.config.ALERT_MONITORING_ENABLED !== true || !this.config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("ALERT_FILTER_UNAVAILABLE");
    const available = new Set((await this.alertSourceFilters()).map(({ id }) => id));
    if (sourceIds.some((id) => !available.has(id))) throw new Error("ALERT_FILTER_UNAVAILABLE");
    return [...new Set(sourceIds)];
  }

  private async workspaceId(actorId: string, accessToken: string) {
    if (!uuid.safeParse(actorId).success || !accessToken) throw new Error("ALERT_READ_FORBIDDEN");
    const workspaceRows = await this.table("personal_workspaces", accessToken, { select: "id", owner_id: `eq.${actorId}`, limit: "1" });
    const workspaceResult = z.array(workspaceRow).safeParse(workspaceRows);
    const workspaceId = workspaceResult.success ? workspaceResult.data[0]?.id : undefined;
    if (!workspaceId) throw new Error("PERSONAL_WORKSPACE_UNAVAILABLE");
    return workspaceId;
  }

  private assertUnsupportedAlertFilters(input: AlertCreateInput | AlertPatchInput) {
    if (this.config.ALERT_MONITORING_ENABLED !== true && ((input.sourceIds?.length ?? 0) > 0 || (input.scheduleId !== undefined && input.scheduleId !== ""))) {
      throw new Error("ALERT_FILTER_UNAVAILABLE");
    }
    if (input.scheduleId !== undefined && input.scheduleId !== "" && !alertSchedules.some(({ id }) => id === input.scheduleId)) throw new Error("ALERT_FILTER_UNAVAILABLE");
  }

  private async writeAlert(token: string, options: { method: "POST"; query: Record<string, string>; headers: Record<string, string>; body: unknown }) {
    const response = await this.request("content_alerts", token, options);
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(alertRow).safeParse(await response.json().catch(() => null));
    if (!result.success || !result.data[0]) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data[0];
  }

  private async table(name: string, token: string, query: Record<string, string>): Promise<unknown> {
    const response = await this.request(name, token, { method: "GET", query });
    if (!response.ok) throw new Error("CONTENT_FEATURE_READ_FAILED");
    return response.json() as Promise<unknown>;
  }

  private request(name: string, token: string, options: { method: "GET" | "POST" | "PATCH" | "DELETE"; query: Record<string, string>; headers?: Record<string, string>; body?: unknown }) {
    const url = new URL(`/rest/v1/${name}`, this.config.SUPABASE_URL);
    for (const [key, value] of Object.entries(options.query)) url.searchParams.set(key, value);
    return this.fetcher(url, {
      method: options.method,
      headers: {
        apikey: this.config.SUPABASE_ANON_KEY!,
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...options.headers,
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
  }

  private async createSignedAudioUrl(token: string, bucket: string, key: string) {
    if (bucket !== "brintellio-private-assets" || key.split("/").length !== 4 || key.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("AUDIO_STORAGE_REFERENCE_INVALID");
    const url = new URL(`/storage/v1/object/sign/${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`, this.config.SUPABASE_URL);
    const response = await this.fetcher(url, { method: "POST", headers: { apikey: this.config.SUPABASE_ANON_KEY!, authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ expiresIn: 3_600 }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
    if (!response.ok) throw new Error("AUDIO_SIGNED_URL_FAILED");
    const parsed = z.object({ signedURL: z.string().min(1) }).passthrough().safeParse(await response.json());
    if (!parsed.success) throw new Error("AUDIO_SIGNED_URL_INVALID");
    const signedPath = parsed.data.signedURL.startsWith("/object/sign/")
      ? `/storage/v1${parsed.data.signedURL}`
      : parsed.data.signedURL;
    const signed = new URL(signedPath, this.config.SUPABASE_URL);
    if (signed.origin !== new URL(this.config.SUPABASE_URL!).origin || !signed.pathname.startsWith("/storage/v1/object/sign/")) throw new Error("AUDIO_SIGNED_URL_INVALID");
    return signed.toString();
  }
}

function parseLibraryCursor(cursor: string | undefined) {
  if (!cursor) return 0;
  const offset = Number(Buffer.from(cursor, "base64url").toString("utf8"));
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) throw new Error("AUDIO_CURSOR_INVALID");
  return offset;
}

function makeLibraryCursor(offset: number) { return Buffer.from(String(offset)).toString("base64url"); }

export function validateTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return value;
  } catch { throw new Error("ALERT_TIME_ZONE_INVALID"); }
}

export function nextAlertRunAt(scheduleId: string, timeZone: string, from = new Date()) {
  const intervalMs: Record<string, number> = { "15m": 15 * 60_000, hourly: 60 * 60_000, "6h": 6 * 60 * 60_000 };
  if (intervalMs[scheduleId]) return new Date(from.valueOf() + intervalMs[scheduleId]!).toISOString();
  if (scheduleId !== "daily") throw new Error("ALERT_SCHEDULE_INVALID");
  validateTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const start = Math.floor(from.valueOf() / 60_000) * 60_000 + 60_000;
  for (let timestamp = start; timestamp <= start + 36 * 60 * 60_000; timestamp += 60_000) {
    const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    if (parts.hour === "09" && parts.minute === "00") return new Date(timestamp).toISOString();
  }
  throw new Error("ALERT_SCHEDULE_NEXT_RUN_UNAVAILABLE");
}
