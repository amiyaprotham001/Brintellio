import { findOwnedWorkspace, privateJson, projectSummary, requireWorkspaceSession, safeError } from "@/lib/workspace/server";

export async function GET() {
  const { session, response: sessionError } = await requireWorkspaceSession();
  if (sessionError || !session) return sessionError;
  try {
    const { workspace, response } = await findOwnedWorkspace(session);
    if (response || !workspace) return response;
    const { data, error } = await session.client
      .from("projects")
      .select("id, name, description, updated_at")
      .eq("workspace_id", workspace.id)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false });
    if (error) return safeError(503, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
    return privateJson({ data: {
      workspace: { id: workspace.id, name: workspace.name, description: workspace.description, type: "personal", actions: { createProject: true } },
      projects: (data ?? []).map(projectSummary),
    } });
  } catch {
    return safeError(503, "WORKSPACE_READ_FAILED", "Workspace data could not be loaded.");
  }
}
