import { NextResponse } from "next/server";
import { z } from "zod";
import { findOwnedWorkspace, isSameOriginMutation, privateJson, projectSummary, requireWorkspaceSession, safeError } from "@/lib/workspace/server";

type RouteContext = { params: Promise<{ workspaceId: string; projectId: string }> };

const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export async function GET(_request: Request, { params }: RouteContext) {
  const { workspaceId, projectId } = await params;
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  try {
    const { workspace, response } = await findOwnedWorkspace(session, workspaceId);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .select("id, name, description, created_at, updated_at")
      .eq("workspace_id", workspace.id)
      .eq("id", projectId)
      .maybeSingle();
    if (error) return safeError(503, "PROJECT_READ_FAILED", "Project data could not be loaded.");
    if (!data) return safeError(404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return privateJson({ data: { project: {
      ...projectSummary(data),
      createdAt: data.created_at,
    } } });
  } catch {
    return safeError(503, "PROJECT_READ_FAILED", "Project data could not be loaded.");
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return safeError(403, "ORIGIN_DENIED", "Request origin is not allowed.");
  const { workspaceId, projectId } = await params;
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return safeError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) return safeError(400, "VALIDATION_ERROR", "Provide a valid project name or description within the supported limits.");
  try {
    const { workspace, response } = await findOwnedWorkspace(session, workspaceId);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .update(parsed.data)
      .eq("workspace_id", workspace.id)
      .eq("id", projectId)
      .select("id, name, description, updated_at")
      .maybeSingle();
    if (error) return safeError(503, "PROJECT_UPDATE_FAILED", "Project could not be updated.");
    if (!data) return safeError(404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return privateJson({ data: { project: projectSummary(data) } });
  } catch {
    return safeError(503, "PROJECT_UPDATE_FAILED", "Project could not be updated.");
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return safeError(403, "ORIGIN_DENIED", "Request origin is not allowed.");
  const { workspaceId, projectId } = await params;
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  try {
    const { workspace, response } = await findOwnedWorkspace(session, workspaceId);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .delete()
      .eq("workspace_id", workspace.id)
      .eq("id", projectId)
      .select("id")
      .maybeSingle();
    if (error) return safeError(503, "PROJECT_DELETE_FAILED", "Project could not be deleted.");
    if (!data) return safeError(404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return safeError(503, "PROJECT_DELETE_FAILED", "Project could not be deleted.");
  }
}
