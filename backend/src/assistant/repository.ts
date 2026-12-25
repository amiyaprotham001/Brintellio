import { createHash } from "node:crypto";
import { z } from "zod";
import type { AiFeatureServices } from "../ai-feature-routes.js";
import { AiFeatureServiceError } from "../ai-feature-routes.js";
import type { AiGateway } from "../ai-gateway.js";
import type { AppConfig } from "../config.js";
import type { DocumentRagRepository, ReadyDocument } from "../document-rag.js";

const uuid = z.string().uuid();
const contextRef = z.object({ type: z.literal("document"), id: uuid, title: z.string().min(1).max(500) }).strict();
const conversationRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, creation_key: uuid, creation_hash: z.string(),
  context_type: z.enum(["general", "documents"]), context_refs: z.array(contextRef), title: z.string().min(1).max(300), updated_at: z.string(),
}).passthrough();
const messageRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, conversation_id: uuid, request_key: uuid,
  role: z.enum(["user", "assistant"]), content: z.string(), citations: z.array(z.unknown()), follow_up_prompts: z.array(z.string()), created_at: z.string(),
}).passthrough();
const workflowRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, feature: z.literal("assistant"), idempotency_key: uuid,
  request_hash: z.string().regex(/^[0-9a-f]{64}$/), status: z.enum(["queued", "running", "completed", "failed", "cancelled"]),
  input: z.record(z.string(), z.unknown()), result: z.record(z.string(), z.unknown()).nullable(), error_code: z.string().nullable(),
  created_at: z.string(), updated_at: z.string(),
}).passthrough();
type ConversationRow = z.infer<typeof conversationRow>;
type WorkflowRow = z.infer<typeof workflowRow>;
export type AssistantInput = { content: string; contextType: "general" | "documents" | "articles" | "research"; contextRefs: Array<{ type: "article" | "document" | "research" | "topic"; id: string; title: string }>; clientRequestId: string };

export function stableAssistantUuid(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function requestHash(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
function encodeCursor(row: Pick<ConversationRow, "updated_at" | "id">) {
  return Buffer.from(JSON.stringify({ updatedAt: row.updated_at, id: row.id })).toString("base64url");
}
function decodeCursor(value: string | undefined) {
  if (!value) return null;
  try {
    const cursor: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof cursor !== "object" || cursor === null) return null;
    const row = cursor as Record<string, unknown>;
    return typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt)) && uuid.safeParse(row.id).success
      ? { updatedAt: row.updatedAt, id: row.id as string } : null;
  } catch { return null; }
}

export class SupabaseAssistantRepository {
  private readonly baseUrl: string;

  constructor(private readonly config: AppConfig, private readonly documents: Pick<DocumentRagRepository, "getReadyDocument" | "searchSections">, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("ASSISTANT_DATABASE_NOT_CONFIGURED");
    this.baseUrl = `${config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  async authorize(ownerId: string, workspaceId: string | null) {
    if (!uuid.safeParse(ownerId).success) return false;
    const rows = await this.select("personal_workspaces", { select: "id", owner_id: `eq.${ownerId}`, limit: "1" });
    const parsed = z.array(z.object({ id: uuid }).strict()).safeParse(rows);
    return parsed.success && parsed.data.some((row) => workspaceId === null || row.id === workspaceId);
  }

  async workspaceId(ownerId: string): Promise<string | null> {
    const rows = await this.select("personal_workspaces", { select: "id", owner_id: `eq.${ownerId}`, limit: "1" });
    const parsed = z.array(z.object({ id: uuid }).strict()).safeParse(rows);
    return parsed.success ? parsed.data[0]?.id ?? null : null;
  }

  async authorizedRefs(ownerId: string, workspaceId: string, refs: AssistantInput["contextRefs"]) {
    if (refs.some((ref) => ref.type !== "document") || new Set(refs.map((ref) => ref.id)).size !== refs.length) {
      throw new AiFeatureServiceError("ACCESS_DENIED");
    }
    const result: Array<{ type: "document"; id: string; title: string }> = [];
    for (const ref of refs) {
      if (!uuid.safeParse(ref.id).success) throw new AiFeatureServiceError("ACCESS_DENIED");
      const document: ReadyDocument | null = await this.documents.getReadyDocument(ownerId, ref.id);
      if (!document || document.workspace_id !== workspaceId) throw new AiFeatureServiceError("ACCESS_DENIED");
      result.push({ type: "document", id: document.id, title: document.original_filename.slice(0, 500) });
    }
    return result;
  }

  async create(ownerId: string, requestId: string, input: { contextType: string; contextRefs?: AssistantInput["contextRefs"] | undefined }) {
    if (input.contextType !== "general" && input.contextType !== "documents") throw new AiFeatureServiceError("ACCESS_DENIED");
    const workspaceId = await this.workspaceId(ownerId);
    if (!workspaceId) throw new AiFeatureServiceError("ACCESS_DENIED");
    const refs = await this.authorizedRefs(ownerId, workspaceId, input.contextRefs ?? []);
    const hash = requestHash({ contextType: input.contextType, contextRefs: refs });
    const result = await this.rpc("create_ai_assistant_conversation", {
      p_owner_id: ownerId, p_creation_key: requestId, p_creation_hash: hash, p_context_type: input.contextType, p_context_refs: refs,
    });
    const id = typeof result === "string" ? result : Array.isArray(result) ? result[0] : null;
    if (!uuid.safeParse(id).success) throw new Error("ASSISTANT_CONVERSATION_CREATE_INVALID");
    return this.get(ownerId, id as string);
  }

  async list(ownerId: string, query: string, cursorValue?: string) {
    const cursor = decodeCursor(cursorValue);
    if (cursorValue && !cursor) throw new Error("ASSISTANT_CURSOR_INVALID");
    const filters: Record<string, string> = {
      select: "id,owner_id,workspace_id,creation_key,creation_hash,context_type,context_refs,title,updated_at",
      owner_id: `eq.${ownerId}`, order: "updated_at.desc,id.desc", limit: "21",
    };
    if (query.trim()) filters.title = `ilike.*${query.trim().replace(/[%_*(),]/g, "")}*`;
    if (cursor) filters.or = `(updated_at.lt.${cursor.updatedAt},and(updated_at.eq.${cursor.updatedAt},id.lt.${cursor.id}))`;
    const rows = this.parseConversations(await this.select("ai_assistant_conversations", filters)).filter((row) => row.owner_id === ownerId);
    return { data: rows.slice(0, 20).map(({ id, title, updated_at }) => ({ id, title, updatedAt: updated_at })), page: { nextCursor: rows.length > 20 ? encodeCursor(rows[19]!) : null } };
  }

  async get(ownerId: string, conversationId: string) {
    if (!uuid.safeParse(conversationId).success) return null;
    const rows = this.parseConversations(await this.select("ai_assistant_conversations", { id: `eq.${conversationId}`, owner_id: `eq.${ownerId}`, limit: "1" }));
    const conversation = rows.find((row) => row.id === conversationId && row.owner_id === ownerId);
    if (!conversation) return null;
    const rawMessages = await this.select("ai_assistant_messages", {
      select: "id,owner_id,workspace_id,conversation_id,request_key,role,content,citations,follow_up_prompts,created_at",
      owner_id: `eq.${ownerId}`, workspace_id: `eq.${conversation.workspace_id}`, conversation_id: `eq.${conversationId}`,
      order: "created_at.asc,id.asc", limit: "200",
    });
    const parsed = z.array(messageRow).safeParse(rawMessages);
    if (!parsed.success) throw new Error("ASSISTANT_MESSAGE_RESPONSE_INVALID");
    return {
      id: conversation.id, title: conversation.title, updatedAt: conversation.updated_at, contextType: conversation.context_type,
      contextRefs: conversation.context_refs, messages: parsed.data.map((message) => ({
        id: message.id, role: message.role, content: message.content, citations: message.citations, followUpPrompts: message.follow_up_prompts,
      })),
    };
  }

  async getConversationRow(ownerId: string, conversationId: string): Promise<ConversationRow | null> {
    if (!uuid.safeParse(conversationId).success) return null;
    const rows = this.parseConversations(await this.select("ai_assistant_conversations", { id: `eq.${conversationId}`, owner_id: `eq.${ownerId}`, limit: "1" }));
    return rows.find((row) => row.owner_id === ownerId && row.id === conversationId) ?? null;
  }

  async enqueueMessage(ownerId: string, conversationId: string, requestId: string, hash: string, input: AssistantInput) {
    return this.rpc("enqueue_assistant_workflow", {
      p_owner_id: ownerId, p_conversation_id: conversationId, p_idempotency_key: requestId, p_request_hash: hash,
      p_input: { content: input.content, contextType: input.contextType, contextRefs: input.contextRefs },
    });
  }

  async getWorkflow(ownerId: string, taskId: string): Promise<WorkflowRow | null> {
    const rows = await this.select("ai_feature_workflows", {
      select: "id,owner_id,workspace_id,feature,idempotency_key,request_hash,status,input,result,error_code,created_at,updated_at",
      id: `eq.${taskId}`, owner_id: `eq.${ownerId}`, feature: "eq.assistant", limit: "1",
    });
    const parsed = z.array(workflowRow).safeParse(rows);
    if (!parsed.success) throw new Error("ASSISTANT_WORKFLOW_RESPONSE_INVALID");
    return parsed.data[0] ?? null;
  }

  async findByIdempotency(ownerId: string, requestId: string): Promise<WorkflowRow | null> {
    const rows = await this.select("ai_feature_workflows", {
      select: "id,owner_id,workspace_id,feature,idempotency_key,request_hash,status,input,result,error_code,created_at,updated_at",
      owner_id: `eq.${ownerId}`, feature: "eq.assistant", idempotency_key: `eq.${requestId}`, limit: "1",
    });
    const parsed = z.array(workflowRow).safeParse(rows);
    if (!parsed.success) throw new Error("ASSISTANT_WORKFLOW_RESPONSE_INVALID");
    return parsed.data[0] ?? null;
  }

  async conversationMessages(ownerId: string, workspaceId: string, conversationId: string) {
    const rows = await this.select("ai_assistant_messages", {
      select: "id,owner_id,workspace_id,conversation_id,request_key,role,content,citations,follow_up_prompts,created_at",
      owner_id: `eq.${ownerId}`, workspace_id: `eq.${workspaceId}`, conversation_id: `eq.${conversationId}`,
      order: "created_at.desc,id.desc", limit: "40",
    });
    const parsed = z.array(messageRow).safeParse(rows);
    if (!parsed.success) throw new Error("ASSISTANT_MESSAGE_RESPONSE_INVALID");
    return parsed.data.reverse();
  }

  updateState(input: { workflowId: string; jobId: string; workerId: string; status: "running" | "completed" | "failed"; result?: Record<string, unknown>; errorCode?: string; assistantRequestKey?: string }) {
    return this.rpc("set_assistant_workflow_state", {
      p_workflow_id: input.workflowId, p_job_id: input.jobId, p_worker_id: input.workerId, p_status: input.status,
      p_result: input.result ?? null, p_error_code: input.errorCode ?? null, p_assistant_request_key: input.assistantRequestKey ?? null,
    }).then((result) => {
      if (result !== true) throw new Error("ASSISTANT_WORKFLOW_LEASE_OR_STATE_LOST");
    });
  }

  retry(ownerId: string, taskId: string, requestId: string) {
    return this.rpc("request_ai_feature_retry", { p_owner_id: ownerId, p_workflow_id: taskId, p_idempotency_key: requestId, p_feature: "assistant", p_job_type: "assistant" });
  }
  cancel(ownerId: string, taskId: string) {
    return this.rpc("cancel_ai_feature_workflow", { p_owner_id: ownerId, p_workflow_id: taskId, p_feature: "assistant", p_job_type: "assistant" });
  }
  async retryCount(ownerId: string, taskId: string) {
    const rows = await this.select("ai_feature_workflow_retries", { select: "id", owner_id: `eq.${ownerId}`, workflow_id: `eq.${taskId}`, limit: "4" });
    return z.array(z.object({ id: uuid }).passthrough()).parse(rows).length;
  }

  async searchContext(ownerId: string, workspaceId: string, conversation: ConversationRow, query: string) {
    const refs = await this.authorizedRefs(ownerId, workspaceId, conversation.context_refs);
    const found = await Promise.all(refs.map(async (ref) => {
      const document = await this.documents.getReadyDocument(ownerId, ref.id);
      if (!document || document.workspace_id !== workspaceId) throw new AiFeatureServiceError("ACCESS_DENIED");
      return this.documents.searchSections(ownerId, workspaceId, document, query);
    }));
    return found.flat().slice(0, 24);
  }

  private parseConversations(value: unknown) {
    const parsed = z.array(conversationRow).safeParse(value);
    if (!parsed.success) throw new Error("ASSISTANT_CONVERSATION_RESPONSE_INVALID");
    return parsed.data;
  }
  private async select(table: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.baseUrl}/${table}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const response = await this.request(url, { method: "GET", headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("ASSISTANT_DATABASE_READ_FAILED");
    return response.json().catch(() => null) as Promise<unknown>;
  }
  private async rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const response = await this.request(new URL(`${this.baseUrl}/rpc/${name}`), {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      if (detail.includes("idempotency conflict")) throw new AiFeatureServiceError("IDEMPOTENCY_CONFLICT");
      if (detail.includes("unavailable") || detail.includes("context changed")) throw new AiFeatureServiceError("ACCESS_DENIED");
      throw new Error("ASSISTANT_DATABASE_WRITE_FAILED");
    }
    return response.status === 204 ? null : response.json() as Promise<unknown>;
  }
  private request(url: URL, init: RequestInit) {
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    return this.fetcher(url, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
  }
}

function taskResponse(row: WorkflowRow, retries: number) {
  const conversationId = typeof row.input.conversationId === "string" ? row.input.conversationId : "";
  const message = row.result?.assistantMessage;
  return {
    taskId: row.id, conversationId, status: row.status,
    ...(row.status === "completed" && message ? { assistantMessage: message } : {}),
    actions: { retry: row.status === "failed" && retries < 3, cancel: row.status === "queued" || row.status === "running" },
  };
}

export function createAssistantApplicationService(repository: SupabaseAssistantRepository, gateway: AiGateway): NonNullable<AiFeatureServices["assistant"]> {
  if (!gateway.supportsTask("assistant_chat") || !gateway.supportsTask("assistant_reply")) throw new Error("ASSISTANT_MODEL_CAPABILITY_UNAVAILABLE");
  const capabilities = { enabled: true as const, streaming: false as const, contexts: [{ type: "general" as const, label: "General" }, { type: "documents" as const, label: "Documents" }] };
  return {
    capabilities,
    list: (ownerId, query, cursor) => repository.list(ownerId, query, cursor),
    get: (ownerId, conversationId) => repository.get(ownerId, conversationId),
    create: (ownerId, requestId, input) => repository.create(ownerId, requestId, input),
    async send(ownerId, conversationId, requestId, input) {
      const conversation = await repository.getConversationRow(ownerId, conversationId);
      if (!conversation) throw new AiFeatureServiceError("ACCESS_DENIED");
      if (conversation.context_type !== input.contextType) throw new AiFeatureServiceError("ACCESS_DENIED");
      const workspaceId = conversation.workspace_id;
      const refs = await repository.authorizedRefs(ownerId, workspaceId, input.contextRefs);
      if (JSON.stringify(refs) !== JSON.stringify(conversation.context_refs)) throw new AiFeatureServiceError("ACCESS_DENIED");
      const request = { conversationId, content: input.content, contextType: input.contextType, contextRefs: refs };
      const hash = requestHash(request);
      const existing = await repository.findByIdempotency(ownerId, requestId);
      if (existing && existing.request_hash !== hash) throw new AiFeatureServiceError("IDEMPOTENCY_CONFLICT");
      const result = await repository.enqueueMessage(ownerId, conversationId, requestId, hash, { ...input, contextRefs: refs });
      const row = Array.isArray(result) && result[0] && typeof result[0] === "object" ? result[0] as Record<string, unknown> : null;
      if (!row || typeof row.workflow_id !== "string" || !uuid.safeParse(row.workflow_id).success) throw new Error("ASSISTANT_ENQUEUE_RESPONSE_INVALID");
      return { data: { taskId: row.workflow_id, conversationId, status: row.status === "running" ? "running" : "queued" } };
    },
    async task(ownerId, taskId, conversationId) {
      const row = await repository.getWorkflow(ownerId, taskId);
      if (!row || row.input.conversationId !== conversationId) return null;
      const retries = row.status === "failed" ? await repository.retryCount(ownerId, taskId) : 0;
      return taskResponse(row, retries);
    },
    async retry(ownerId, taskId, requestId) {
      const result = await repository.retry(ownerId, taskId, requestId);
      if (result !== taskId) return null;
      const row = await repository.getWorkflow(ownerId, taskId);
      if (!row || (row.status !== "queued" && row.status !== "running")) return null;
      return { data: { taskId: row.id, conversationId: String(row.input.conversationId ?? ""), status: row.status === "running" ? "running" : "queued" } };
    },
    async cancel(ownerId, taskId, conversationId) {
      const row = await repository.getWorkflow(ownerId, taskId);
      if (!row || row.input.conversationId !== conversationId) return null;
      await repository.cancel(ownerId, taskId);
      const updated = await repository.getWorkflow(ownerId, taskId);
      return updated ? taskResponse(updated, 0) : null;
    },
  };
}

export function assistantTaskRequestId(conversationId: string, clientRequestId: string) {
  return stableAssistantUuid(`assistant:${conversationId}:${clientRequestId}`);
}
