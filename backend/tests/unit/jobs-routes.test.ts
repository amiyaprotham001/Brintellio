import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";

const owner = "10000000-0000-4000-8000-000000000001";
const workspace = "20000000-0000-4000-8000-000000000002";
const jobId = "30000000-0000-4000-8000-000000000003";
const scheduleId = "40000000-0000-4000-8000-000000000004";
const jobRow = {
  id: jobId, owner_id: owner, workspace_id: workspace, job_type: "research", input_ref: { taskId: "task-1" },
  status: "queued", progress: { completed: 0, total: null }, idempotency_key: "research:task-1",
  retry_count: 0, timeout_seconds: 60, result_ref: null, error_category: null,
  attempts: 0, max_retries: 3, available_at: "2026-12-16T00:00:00Z", lease_owner: null,
  lease_expires_at: null, cancellation_requested: false, started_at: null, finished_at: null,
  created_at: "2026-12-16T00:00:00Z", updated_at: "2026-12-16T00:00:00Z",
};

function createJobsApp() {
  const requests: Array<{ path: string; body: unknown; authorization: string | null }> = [];
  const fetcher: typeof fetch = vi.fn(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = init?.body ? JSON.parse(String(init.body)) as unknown : null;
    requests.push({ path: url.pathname, body, authorization: new Headers(init?.headers).get("authorization") });
    if (url.pathname.endsWith("/create_background_job")) return Response.json(jobRow);
    if (url.pathname.endsWith("/cancel_background_job")) return Response.json(jobRow);
    if (url.pathname.endsWith("/create_background_job_schedule")) return Response.json({ id: scheduleId, schedule_key: "daily-digest", job_type: "digest_generation", enabled: true, next_run_at: "2026-12-17T00:00:00Z" });
    if (url.pathname.endsWith("/cancel_background_job_schedule")) return Response.json(true);
    if (url.pathname.endsWith("/background_jobs")) return Response.json(url.searchParams.get("id") === `eq.${jobId}` ? [jobRow] : []);
    return Response.json({ message: "not found" }, { status: 404 });
  });
  const app = createApp({
    config: loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project-ref.supabase.co", SUPABASE_ANON_KEY: "test-anon-key" }),
    fetcher,
    verifyAccessToken: async (token) => token === "valid-token"
      ? { authenticated: true, actorId: owner }
      : { authenticated: false, unavailable: false },
    enabledJobTypes: ["research", "digest_generation"],
  });
  return { app, requests, fetcher };
}

function authRequest(path: string, init: RequestInit = {}) {
  return new Request(`https://backend.test${path}`, {
    ...init,
    headers: { authorization: "Bearer valid-token", ...(init.headers ?? {}) },
  });
}

describe("background job routes", () => {
  it("requires verified identity before database operations", async () => {
    const { app, fetcher } = createJobsApp();
    const response = await app.request("/api/v1/jobs/30000000-0000-4000-8000-000000000003");
    expect(response.status).toBe(401);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns only owner-visible status and forwards idempotency data without client owner fields", async () => {
    const { app, requests } = createJobsApp();
    const response = await app.request(authRequest(`/api/v1/jobs/${jobId}`));
    expect(response.status).toBe(200);
    const responseBody = await response.json() as { data: { job: Record<string, unknown> } };
    expect(responseBody).toMatchObject({ data: { job: { id: jobId, status: "queued" } } });
    expect(responseBody.data.job).not.toHaveProperty("lease_owner");
    expect(responseBody.data.job).not.toHaveProperty("available_at");

    const accepted = await app.request(authRequest("/api/v1/jobs", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId: workspace, jobType: "research", inputRef: { taskId: "task-1" }, idempotencyKey: "stable-task-key" }),
    }));
    expect(accepted.status).toBe(202);
    expect(await accepted.json()).toMatchObject({ data: { job: { id: jobId, status: "queued" } } });
    expect(requests.at(-1)).toMatchObject({
      path: "/rest/v1/rpc/create_background_job",
      authorization: "Bearer valid-token",
      body: { p_workspace_id: workspace, p_job_type: "research", p_idempotency_key: "stable-task-key" },
    });
    expect(JSON.stringify(requests.at(-1)?.body)).not.toContain("owner_id");
  });

  it("returns not found when RLS hides another owner's job", async () => {
    const { app } = createJobsApp();
    const response = await app.request(authRequest(`/api/v1/jobs/${scheduleId}`));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: "JOB_NOT_FOUND" } });
  });

  it("projects full cancellation RPC rows into the public job response", async () => {
    const { app } = createJobsApp();
    const response = await app.request(authRequest(`/api/v1/jobs/${jobId}/cancel`, { method: "POST" }));
    expect(response.status).toBe(200);
    const body = await response.json() as { data: { job: Record<string, unknown> } };
    expect(body.data.job).toMatchObject({ id: jobId, status: "queued" });
    expect(body.data.job).not.toHaveProperty("lease_owner");
    expect(body.data.job).not.toHaveProperty("max_retries");
  });

  it("creates and disables owner schedules through scoped RPCs", async () => {
    const { app, requests } = createJobsApp();
    const created = await app.request(authRequest("/api/v1/job-schedules", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId: workspace, jobType: "digest_generation", scheduleKey: "daily-digest", inputRef: { digest: "daily" }, intervalSeconds: 86_400 }),
    }));
    expect(created.status).toBe(201);
    expect((await created.json() as { data: { schedule: { id: string } } }).data.schedule.id).toBe(scheduleId);
    const cancelled = await app.request(authRequest(`/api/v1/job-schedules/${scheduleId}`, { method: "DELETE" }));
    expect(cancelled.status).toBe(204);
    expect(requests.map((request) => request.path)).toEqual([
      "/rest/v1/rpc/create_background_job_schedule", "/rest/v1/rpc/cancel_background_job_schedule",
    ]);
  });

  it("does not accept queue work without a registered worker handler", async () => {
    const requests: string[] = [];
    const app = createApp({
      config: loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project-ref.supabase.co", SUPABASE_ANON_KEY: "test-anon-key" }),
      fetcher: vi.fn(async (input) => {
        requests.push(String(input));
        return Response.json(jobRow);
      }),
      verifyAccessToken: async () => ({ authenticated: true, actorId: owner }),
    });
    const response = await app.request(authRequest("/api/v1/jobs", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId: workspace, jobType: "research", inputRef: { taskId: "task-1" }, idempotencyKey: "stable-task-key" }),
    }));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "JOB_TYPE_DISABLED" } });
    expect(requests).toHaveLength(0);
  });
});
