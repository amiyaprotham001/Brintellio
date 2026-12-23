import { createRoute, z } from "@hono/zod-openapi";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "../auth.js";
import type { AppConfig } from "../config.js";
import type { AppEnv } from "../types.js";
import { jobTypes, type JobType } from "./contracts.js";

const idSchema = z.string().uuid();
const jobTypeSchema = z.enum(jobTypes);
const emptyQuery = z.object({}).strict();
const jobRowSchema = z.object({
  id: idSchema,
  owner_id: idSchema,
  workspace_id: idSchema,
  job_type: jobTypeSchema,
  input_ref: z.record(z.string(), z.unknown()),
  status: z.enum(["queued", "running", "succeeded", "failed", "cancelled", "dead_letter"]),
  progress: z.record(z.string(), z.unknown()),
  idempotency_key: z.string(),
  retry_count: z.number().int(),
  timeout_seconds: z.number().int(),
  result_ref: z.record(z.string(), z.unknown()).nullable(),
  error_category: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
}).passthrough();
const scheduleRowSchema = z.object({ id: idSchema, schedule_key: z.string(), job_type: jobTypeSchema, enabled: z.boolean(), next_run_at: z.string() }).passthrough();
const jobResponse = z.object({ data: z.object({ job: jobRowSchema }) }).strict();
const scheduleResponse = z.object({ data: z.object({ schedule: scheduleRowSchema }) }).strict();
const errorResponse = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }) });
const createJobBody = z.object({
  workspaceId: idSchema,
  jobType: jobTypeSchema,
  inputRef: z.record(z.string(), z.unknown()).refine((value) => JSON.stringify(value).length <= 8192),
  idempotencyKey: z.string().trim().min(1).max(160),
  timeoutSeconds: z.number().int().min(1).max(600).default(60),
}).strict();
const jobParams = z.object({ jobId: idSchema }).strict();
const scheduleParams = z.object({ scheduleId: idSchema }).strict();
const createScheduleBody = z.object({
  workspaceId: idSchema,
  jobType: jobTypeSchema,
  scheduleKey: z.string().trim().min(1).max(120),
  inputRef: z.record(z.string(), z.unknown()).refine((value) => JSON.stringify(value).length <= 8192),
  intervalSeconds: z.number().int().min(60).max(2_678_400),
  misfirePolicy: z.enum(["coalesce", "skip"]).default("coalesce"),
}).strict();

const response = (description: string, schema: z.ZodType) => ({ description, content: { "application/json": { schema } } });

const createJobRoute = createRoute({
  method: "post", path: "/api/v1/jobs", request: { query: emptyQuery, body: { content: { "application/json": { schema: createJobBody } } } }, security: [{ bearerAuth: [] }],
  responses: { 202: response("Job durably accepted or an idempotent prior submission returned.", jobResponse), 400: response("Invalid job request.", errorResponse), 401: response("Authentication required.", errorResponse), 403: response("Workspace access denied.", errorResponse), 404: response("Requested resource not found.", errorResponse), 503: response("Job service unavailable or type disabled.", errorResponse) },
});
const getJobRoute = createRoute({
  method: "get", path: "/api/v1/jobs/{jobId}", request: { params: jobParams, query: emptyQuery }, security: [{ bearerAuth: [] }],
  responses: { 200: response("Owner-scoped job status.", jobResponse), 400: response("Invalid job identifier.", errorResponse), 401: response("Authentication required.", errorResponse), 403: response("Access denied.", errorResponse), 404: response("Job not found.", errorResponse), 503: response("Job service unavailable.", errorResponse) },
});
const cancelJobRoute = createRoute({
  method: "post", path: "/api/v1/jobs/{jobId}/cancel", request: { params: jobParams, query: emptyQuery }, security: [{ bearerAuth: [] }],
  responses: { 200: response("Cancellation accepted or job is already terminal.", jobResponse), 400: response("Invalid job identifier.", errorResponse), 401: response("Authentication required.", errorResponse), 403: response("Access denied.", errorResponse), 404: response("Job not found.", errorResponse), 503: response("Job service unavailable.", errorResponse) },
});
const createScheduleRoute = createRoute({
  method: "post", path: "/api/v1/job-schedules", request: { query: emptyQuery, body: { content: { "application/json": { schema: createScheduleBody } } } }, security: [{ bearerAuth: [] }],
  responses: { 201: response("Recurring interval schedule created or prior idempotent schedule returned.", scheduleResponse), 400: response("Invalid schedule request.", errorResponse), 401: response("Authentication required.", errorResponse), 403: response("Workspace access denied.", errorResponse), 404: response("Requested resource not found.", errorResponse), 503: response("Schedule service unavailable or type disabled.", errorResponse) },
});
const cancelScheduleRoute = createRoute({
  method: "delete", path: "/api/v1/job-schedules/{scheduleId}", request: { params: scheduleParams, query: emptyQuery }, security: [{ bearerAuth: [] }],
  responses: { 204: { description: "Schedule disabled." }, 400: response("Invalid schedule identifier.", errorResponse), 401: response("Authentication required.", errorResponse), 403: response("Access denied.", errorResponse), 404: response("Schedule not found.", errorResponse), 503: response("Schedule service unavailable.", errorResponse) },
});

function getAccessToken(context: Context<AppEnv>) {
  return /^Bearer\s+([^\s]+)$/i.exec(context.req.header("authorization") ?? "")?.[1] ?? "";
}

function error(context: Context<AppEnv>, status: 400 | 401 | 403 | 404 | 503, code: string, message: string) {
  const body = { error: { code, message, requestId: context.get("requestId") } };
  switch (status) {
    case 400: return context.json(body, 400);
    case 401: return context.json(body, 401);
    case 403: return context.json(body, 403);
    case 404: return context.json(body, 404);
    case 503: return context.json(body, 503);
  }
}

function presentJob(row: z.infer<typeof jobRowSchema>) {
  return {
    data: {
      job: {
        id: row.id,
        owner_id: row.owner_id,
        workspace_id: row.workspace_id,
        job_type: row.job_type,
        input_ref: row.input_ref,
        status: row.status,
        progress: row.progress,
        idempotency_key: row.idempotency_key,
        retry_count: row.retry_count,
        timeout_seconds: row.timeout_seconds,
        result_ref: row.result_ref,
        error_category: row.error_category,
        created_at: row.created_at,
        updated_at: row.updated_at,
      },
    },
  };
}

async function callRpc(config: AppConfig, token: string, name: string, body: Record<string, unknown>, fetcher: typeof fetch) {
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return { ok: false as const, status: 503, data: null };
  try {
    const response = await fetcher(new URL(`/rest/v1/rpc/${name}`, config.SUPABASE_URL), {
      method: "POST",
      headers: { apikey: config.SUPABASE_ANON_KEY, authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(config.SUPABASE_REST_TIMEOUT_MS),
    });
    return { ok: response.ok, status: response.status, data: response.ok ? await response.json() as unknown : null };
  } catch {
    return { ok: false as const, status: 0, data: null };
  }
}

function rpcFailure(context: Context<AppEnv>, status: number, code: string) {
  if (status === 401) return error(context, 401, "UNAUTHENTICATED", "A valid bearer token is required.");
  if (status === 403) return error(context, 403, "ACCESS_DENIED", "The requested operation is not allowed.");
  return error(context, 503, code, "The job service is not available for this operation.");
}

export function registerJobRoutes(
  app: OpenAPIHono<AppEnv>,
  config: AppConfig,
  fetcher: typeof fetch,
  verifier?: TokenVerifier,
  enabledJobTypes: readonly JobType[] = [],
) {
  app.use("/api/v1/jobs", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));
  app.use("/api/v1/jobs/*", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));
  app.use("/api/v1/job-schedules", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));
  app.use("/api/v1/job-schedules/*", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));

  app.openapi(createJobRoute, async (context) => {
    const body = context.req.valid("json");
    if (!enabledJobTypes.includes(body.jobType)) return error(context, 503, "JOB_TYPE_DISABLED", "No worker is configured for this job type.");
    const result = await callRpc(config, getAccessToken(context), "create_background_job", {
      p_workspace_id: body.workspaceId,
      p_job_type: body.jobType,
      p_input_ref: body.inputRef,
      p_idempotency_key: body.idempotencyKey,
      p_timeout_seconds: body.timeoutSeconds,
    }, fetcher);
    if (!result.ok) return rpcFailure(context, result.status, "JOB_SUBMISSION_UNAVAILABLE");
    const row = jobRowSchema.safeParse(Array.isArray(result.data) ? result.data[0] : result.data);
    if (!row.success) return error(context, 503, "JOB_RESPONSE_INVALID", "The job service returned an invalid response.");
    return context.json(presentJob(row.data), 202);
  });

  app.openapi(getJobRoute, async (context) => {
    const { jobId } = context.req.valid("param");
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return error(context, 503, "JOB_READ_UNAVAILABLE", "Job status is unavailable.");
    const url = new URL("/rest/v1/background_jobs", config.SUPABASE_URL);
    url.searchParams.set("select", "id,owner_id,workspace_id,job_type,input_ref,status,progress,idempotency_key,retry_count,timeout_seconds,result_ref,error_category,created_at,updated_at");
    url.searchParams.set("id", `eq.${jobId}`);
    url.searchParams.set("limit", "1");
    try {
      const result = await fetcher(url, {
        headers: { apikey: config.SUPABASE_ANON_KEY, authorization: `Bearer ${getAccessToken(context)}`, accept: "application/json" },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(config.SUPABASE_REST_TIMEOUT_MS),
      });
      if (!result.ok) return rpcFailure(context, result.status, "JOB_READ_UNAVAILABLE");
      const rows = z.array(jobRowSchema).safeParse(await result.json());
      const job = rows.success ? rows.data[0] : undefined;
      return job ? context.json(presentJob(job), 200) : error(context, 404, "JOB_NOT_FOUND", "Job was not found.");
    } catch {
      return error(context, 503, "JOB_READ_UNAVAILABLE", "Job status is unavailable.");
    }
  });

  app.openapi(cancelJobRoute, async (context) => {
    const { jobId } = context.req.valid("param");
    const result = await callRpc(config, getAccessToken(context), "cancel_background_job", { p_job_id: jobId }, fetcher);
    if (!result.ok) return rpcFailure(context, result.status, "JOB_CANCEL_UNAVAILABLE");
    const row = jobRowSchema.safeParse(Array.isArray(result.data) ? result.data[0] : result.data);
    return row.success ? context.json(presentJob(row.data), 200) : error(context, 404, "JOB_NOT_FOUND", "Job was not found.");
  });

  app.openapi(createScheduleRoute, async (context) => {
    const body = context.req.valid("json");
    if (!enabledJobTypes.includes(body.jobType)) return error(context, 503, "JOB_TYPE_DISABLED", "No worker is configured for this job type.");
    const result = await callRpc(config, getAccessToken(context), "create_background_job_schedule", {
      p_workspace_id: body.workspaceId, p_job_type: body.jobType, p_schedule_key: body.scheduleKey,
      p_input_ref: body.inputRef, p_interval_seconds: body.intervalSeconds, p_misfire_policy: body.misfirePolicy,
    }, fetcher);
    if (!result.ok) return rpcFailure(context, result.status, "JOB_SCHEDULE_UNAVAILABLE");
    const row = scheduleRowSchema.safeParse(Array.isArray(result.data) ? result.data[0] : result.data);
    return row.success
      ? context.json({ data: { schedule: row.data } }, 201)
      : error(context, 503, "JOB_SCHEDULE_RESPONSE_INVALID", "The schedule service returned an invalid response.");
  });

  app.openapi(cancelScheduleRoute, async (context) => {
    const { scheduleId } = context.req.valid("param");
    const result = await callRpc(config, getAccessToken(context), "cancel_background_job_schedule", { p_schedule_id: scheduleId }, fetcher);
    if (!result.ok) return rpcFailure(context, result.status, "JOB_SCHEDULE_CANCEL_UNAVAILABLE");
    return result.data === true || (Array.isArray(result.data) && result.data.length > 0)
      ? context.body(null, 204)
      : error(context, 404, "JOB_SCHEDULE_NOT_FOUND", "Schedule was not found.");
  });
}
