import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseClient = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;
type WorkspaceSession = { client: SupabaseClient; userId: string };

function apiError(status: number, code: string, message: string) {
  return privateJson({ error: { code, message } }, { status });
}

export function privateJson(body: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(body, { ...init, headers });
}

export async function requireWorkspaceSession(): Promise<{ session: WorkspaceSession; response?: never } | { session?: never; response: NextResponse }> {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return { response: apiError(503, "SERVICE_UNAVAILABLE", "Workspace service is not configured.") };
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return { response: apiError(401, "UNAUTHENTICATED", "A valid session is required.") };
    return { session: { client, userId: data.user.id } };
  } catch {
    return { response: apiError(503, "SERVICE_UNAVAILABLE", "Workspace service is unavailable.") };
  }
}

export async function findOwnedWorkspace(session: WorkspaceSession, workspaceId?: string) {
  let query = session.client.from("personal_workspaces").select("id, name, description").eq("owner_id", session.userId);
  if (workspaceId) query = query.eq("id", workspaceId);
  const { data, error } = await query.maybeSingle();
  if (error) return { workspace: null, response: apiError(503, "WORKSPACE_READ_FAILED", "Workspace data could not be loaded.") };
  if (!data) return { workspace: null, response: apiError(404, "WORKSPACE_NOT_FOUND", "Personal workspace was not found.") };
  return { workspace: data, response: null };
}

export function isSameOriginMutation(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const requestUrl = new URL(request.url);
    if (origin === requestUrl.origin) return true;

    const proxyOrigin = request.headers.get("x-brintellio-public-origin");
    const isLoopbackOrigin = requestUrl.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(requestUrl.hostname);
    if (!isLoopbackOrigin || proxyOrigin !== origin) return false;

    const externalOrigin = new URL(origin);
    return externalOrigin.protocol === "https:" && externalOrigin.origin === origin;
  } catch {
    return false;
  }
}

export function projectSummary(row: { id: string; name: string; description: string | null; updated_at: string }) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    updatedAt: row.updated_at,
    actions: { edit: true, delete: true },
  };
}

export function safeError(status: number, code: string, message: string) {
  return apiError(status, code, message);
}
