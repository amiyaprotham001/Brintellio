import { z } from "zod";
import { findOwnedWorkspace, isSameOriginMutation, privateJson, projectSummary, requireWorkspaceSession, safeError } from "@/lib/workspace/server";

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
}).strict();

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { workspaceId } = await params;
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  try {
    const { workspace, response } = await findOwnedWorkspace(session, workspaceId);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .select("id, name, description, updated_at")
      .eq("workspace_id", workspace.id)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false });
    if (error) return safeError(503, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
    return privateJson({ data: (data ?? []).map(projectSummary), page: { nextCursor: null } });
  } catch {
    return safeError(503, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return safeError(403, "ORIGIN_DENIED", "Request origin is not allowed.");
  const { workspaceId } = await params;
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return safeError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) return safeError(400, "VALIDATION_ERROR", "Enter a project name and a description within the supported limits.");
  try {
    const { workspace, response } = await findOwnedWorkspace(session, workspaceId);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .insert({ workspace_id: workspace.id, name: parsed.data.name, description: parsed.data.description || null })
      .select("id, name, description, updated_at")
      .single();
    if (error || !data) return safeError(503, "PROJECT_CREATE_FAILED", "Project could not be created.");
    return privateJson({ data: { project: projectSummary(data) } }, { status: 201 });
  } catch {
    return safeError(503, "PROJECT_CREATE_FAILED", "Project could not be created.");
  }
}
