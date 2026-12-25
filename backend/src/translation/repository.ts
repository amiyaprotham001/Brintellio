import { createHash } from "node:crypto";
import { z } from "zod";
import type { AiFeatureServices } from "../ai-feature-routes.js";
import { AiFeatureServiceError } from "../ai-feature-routes.js";
import type { AiGateway } from "../ai-gateway.js";
import type { AppConfig } from "../config.js";

const uuid = z.string().uuid();
const languages = [
  { code: "ar", label: "Arabic" }, { code: "bn", label: "Bengali" }, { code: "de", label: "German" },
  { code: "en", label: "English" }, { code: "es", label: "Spanish" }, { code: "fr", label: "French" },
  { code: "hi", label: "Hindi" }, { code: "ja", label: "Japanese" }, { code: "pt", label: "Portuguese" },
  { code: "zh-Hans", label: "Chinese (Simplified)" },
] as const;
const simplificationStyles = [
  { code: "plain", label: "Plain language" },
  { code: "concise", label: "Concise" },
  { code: "child-friendly", label: "Child-friendly" },
] as const;
const workflowRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, feature: z.literal("translate"), idempotency_key: uuid,
  request_hash: z.string().regex(/^[0-9a-f]{64}$/), status: z.enum(["queued", "running", "completed", "failed", "cancelled"]),
  input: z.record(z.string(), z.unknown()), result: z.record(z.string(), z.unknown()).nullable(), error_code: z.string().nullable(),
  created_at: z.string(), updated_at: z.string(),
}).passthrough();
type WorkflowRow = z.infer<typeof workflowRow>;
export type TranslationInput = { text: string; sourceLanguage: string; targetLanguage: string; mode: "translate" | "simplify"; style?: string | undefined };

function requestHash(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
function encodeCursor(row: Pick<WorkflowRow, "created_at" | "id">) {
  return Buffer.from(JSON.stringify({ createdAt: row.created_at, id: row.id })).toString("base64url");
}
function decodeCursor(value: string | undefined) {
  if (!value) return null;
  try {
    const cursor: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof cursor !== "object" || cursor === null) return null;
    const row = cursor as Record<string, unknown>;
    return typeof row.createdAt === "string" && Number.isFinite(Date.parse(row.createdAt)) && uuid.safeParse(row.id).success
      ? { createdAt: row.createdAt, id: row.id as string } : null;
  } catch { return null; }
}

export class SupabaseTranslationRepository {
  private readonly baseUrl: string;
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("TRANSLATION_DATABASE_NOT_CONFIGURED");
    this.baseUrl = `${config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  async authorize(ownerId: string, workspaceId: string | null) {
    if (!uuid.safeParse(ownerId).success) return false;
    const rows = await this.select("personal_workspaces", { select: "id", owner_id: `eq.${ownerId}`, limit: "1" });
    const parsed = z.array(z.object({ id: uuid }).strict()).safeParse(rows);
    return parsed.success && parsed.data.some((row) => workspaceId === null || row.id === workspaceId);
  }
  async findByIdempotency(ownerId: string, requestId: string) {
    const rows = await this.rows({ owner_id: `eq.${ownerId}`, feature: "eq.translate", idempotency_key: `eq.${requestId}`, limit: "1" });
    return rows.find((row) => row.owner_id === ownerId) ?? null;
  }
  enqueue(ownerId: string, requestId: string, hash: string, input: TranslationInput) {
    return this.rpc("enqueue_translation_workflow", { p_owner_id: ownerId, p_idempotency_key: requestId, p_request_hash: hash, p_input: input });
  }
  async list(ownerId: string, query = "", cursorValue?: string) {
    const cursor = decodeCursor(cursorValue);
    if (cursorValue && !cursor) throw new Error("TRANSLATION_CURSOR_INVALID");
    const filters: Record<string, string> = { owner_id: `eq.${ownerId}`, feature: "eq.translate", order: "created_at.desc,id.desc", limit: "21" };
    if (query.trim()) filters["input->>text"] = `ilike.*${query.trim().replace(/[%_*(),]/g, "")}*`;
    if (cursor) filters.or = `(created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id}))`;
    const rows = (await this.rows(filters)).filter((row) => row.owner_id === ownerId && row.feature === "translate");
    return {
      data: rows.slice(0, 20).map((row) => ({
        id: row.id, status: row.status, text: typeof row.input.text === "string" ? row.input.text.slice(0, 180) : "Translation",
        mode: row.input.mode === "simplify" ? "simplify" : "translate", createdAt: row.created_at,
      })),
      page: { nextCursor: rows.length > 20 ? encodeCursor(rows[19]!) : null },
    };
  }
  async get(ownerId: string, taskId: string) {
    const row = (await this.rows({ id: `eq.${taskId}`, owner_id: `eq.${ownerId}`, feature: "eq.translate", limit: "1" })).find((item) => item.id === taskId && item.owner_id === ownerId);
    return row ? this.publicTask(row) : null;
  }
  async getWorkflow(ownerId: string, taskId: string) {
    const row = (await this.rows({ id: `eq.${taskId}`, owner_id: `eq.${ownerId}`, feature: "eq.translate", limit: "1" })).find((item) => item.id === taskId);
    return row ?? null;
  }
  updateState(input: { workflowId: string; jobId: string; workerId: string; status: "running" | "completed" | "failed"; result?: Record<string, unknown>; errorCode?: string }) {
    return this.rpc("set_translation_workflow_state", {
      p_workflow_id: input.workflowId, p_job_id: input.jobId, p_worker_id: input.workerId, p_status: input.status,
      p_result: input.result ?? null, p_error_code: input.errorCode ?? null,
    }).then((result) => { if (result !== true) throw new Error("TRANSLATION_WORKFLOW_LEASE_OR_STATE_LOST"); });
  }
  async cancel(ownerId: string, taskId: string) {
    return this.rpc("cancel_ai_feature_workflow", { p_owner_id: ownerId, p_workflow_id: taskId, p_feature: "translate", p_job_type: "translation" });
  }
  async taskDetail(ownerId: string, taskId: string) {
    const row = await this.getWorkflow(ownerId, taskId);
    if (!row) return null;
    return { ...this.publicTask(row), actions: { retry: false, cancel: ["queued", "running"].includes(row.status) } };
  }
  private publicTask(row: WorkflowRow) {
    const result = row.result?.result;
    return { id: row.id, status: row.status, ...(result ? { result } : {}) };
  }
  private async rows(query: Record<string, string>): Promise<WorkflowRow[]> {
    const value = await this.select("ai_feature_workflows", { select: "id,owner_id,workspace_id,feature,idempotency_key,request_hash,status,input,result,error_code,created_at,updated_at", ...query });
    const parsed = z.array(workflowRow).safeParse(value);
    if (!parsed.success) throw new Error("TRANSLATION_DATABASE_RESPONSE_INVALID");
    return parsed.data;
  }
  private async select(table: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.baseUrl}/${table}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const response = await this.request(url, { method: "GET", headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("TRANSLATION_DATABASE_READ_FAILED");
    return response.json().catch(() => null) as Promise<unknown>;
  }
  private async rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const response = await this.request(new URL(`${this.baseUrl}/rpc/${name}`), {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      if (detail.includes("idempotency conflict")) throw new AiFeatureServiceError("IDEMPOTENCY_CONFLICT");
      throw new Error("TRANSLATION_DATABASE_WRITE_FAILED");
    }
    return response.status === 204 ? null : response.json() as Promise<unknown>;
  }
  private request(url: URL, init: RequestInit) {
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    return this.fetcher(url, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
  }
}

export const approvedTranslationCapabilities = {
  languages: [...languages], autoDetect: true, simplificationStyles: [...simplificationStyles], maxInputCharacters: 7_000,
};

export function createTranslationApplicationService(repository: SupabaseTranslationRepository, gateway: AiGateway): NonNullable<AiFeatureServices["translate"]> {
  if (!gateway.supportsTask("translate")) throw new Error("TRANSLATION_MODEL_CAPABILITY_UNAVAILABLE");
  const capabilities = { enabled: true as const, ...approvedTranslationCapabilities };
  return {
    capabilities,
    list: (ownerId, query, cursor) => repository.list(ownerId, query, cursor),
    async execute(ownerId, requestId, input) {
      if (input.text.length > capabilities.maxInputCharacters
        || !languages.some((language) => language.code === input.targetLanguage)
        || (input.sourceLanguage === "auto" ? !capabilities.autoDetect : !languages.some((language) => language.code === input.sourceLanguage))
        || (input.mode === "translate" && input.sourceLanguage !== "auto" && input.sourceLanguage === input.targetLanguage)
        || (input.mode === "simplify" && !simplificationStyles.some((style) => style.code === input.style))) {
        throw new AiFeatureServiceError("ACCESS_DENIED");
      }
      if (!gateway.supportsTask("translate")) throw new Error("TRANSLATION_MODEL_UNAVAILABLE");
      const hash = requestHash(input);
      const previous = await repository.findByIdempotency(ownerId, requestId);
      if (previous && previous.request_hash !== hash) throw new AiFeatureServiceError("IDEMPOTENCY_CONFLICT");
      const response = await repository.enqueue(ownerId, requestId, hash, input);
      const row = Array.isArray(response) && response[0] && typeof response[0] === "object" ? response[0] as Record<string, unknown> : null;
      if (!row || typeof row.workflow_id !== "string" || !uuid.safeParse(row.workflow_id).success) throw new Error("TRANSLATION_ENQUEUE_RESPONSE_INVALID");
      const current = await repository.getWorkflow(ownerId, row.workflow_id);
      return { data: { id: row.workflow_id, status: current?.status ?? "queued", result: current?.result?.result ?? null } };
    },
    get: (ownerId, taskId) => repository.taskDetail(ownerId, taskId),
    cancel: async (ownerId, taskId) => {
      const result = await repository.cancel(ownerId, taskId);
      if (result !== taskId) return null;
      return repository.get(ownerId, taskId);
    },
  };
}
