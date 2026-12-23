import { ApiError, requestJson, requestNoContent } from "@/lib/api/client";
import {
  projectCreateRequestSchema,
  projectDetailResponseSchema,
  projectMutationResponseSchema,
  projectUpdateRequestSchema,
  personalWorkspaceResponseSchema,
  isSafeWorkspaceId,
  type PersonalWorkspace,
  type ProjectDetail,
  type ProjectSummary,
} from "@/lib/workspace/contracts";

function pathId(id: string) {
  if (!isSafeWorkspaceId(id)) throw new ApiError("Invalid identifier.", 404, "PROJECT_NOT_FOUND");
  return encodeURIComponent(id);
}

export function workspaceApiPrefix() {
  return process.env.NEXT_PUBLIC_WORKSPACE_API_MODE === "legacy" ? "/api/v1" : "/api/backend/v1";
}
const projectCollectionUrl = (workspaceId: string) => `${workspaceApiPrefix()}/workspaces/${pathId(workspaceId)}/projects`;
const projectUrl = (workspaceId: string, projectId: string) => `${projectCollectionUrl(workspaceId)}/${pathId(projectId)}`;

export async function getPersonalWorkspace(signal?: AbortSignal): Promise<PersonalWorkspace> {
  return requestJson(`${workspaceApiPrefix()}/workspaces/personal`, personalWorkspaceResponseSchema, { signal });
}

export async function getProject(workspaceId: string, projectId: string, signal?: AbortSignal): Promise<ProjectDetail> {
  const project = await requestJson(projectUrl(workspaceId, projectId), projectDetailResponseSchema, { signal });
  if (project.id !== projectId) throw new ApiError("The service returned a different project.", 200, "INVALID_RESPONSE");
  return project;
}

export async function createProject(workspaceId: string, input: unknown): Promise<ProjectSummary> {
  const body = projectCreateRequestSchema.parse(input);
  return requestJson(projectCollectionUrl(workspaceId), projectMutationResponseSchema, {
    method: "POST",
    body: JSON.stringify(body),
  }, 201);
}

export async function updateProject(workspaceId: string, projectId: string, input: unknown): Promise<ProjectSummary> {
  const body = projectUpdateRequestSchema.parse(input);
  const project = await requestJson(projectUrl(workspaceId, projectId), projectMutationResponseSchema, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (project.id !== projectId) throw new ApiError("The service returned a different project.", 200, "INVALID_RESPONSE");
  return project;
}

export function deleteProject(workspaceId: string, projectId: string): Promise<void> {
  return requestNoContent(projectUrl(workspaceId, projectId), { method: "DELETE" });
}
