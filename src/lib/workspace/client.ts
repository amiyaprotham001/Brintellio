import { ApiError, requestJson, requestNoContent } from "@/lib/api/client";
import {
  projectCreateRequestSchema,
  projectDetailResponseSchema,
  projectMutationResponseSchema,
  projectUpdateRequestSchema,
  personalWorkspaceResponseSchema,
  type PersonalWorkspace,
  type ProjectDetail,
  type ProjectSummary,
} from "@/lib/workspace/contracts";

const projectCollectionUrl = (workspaceId: string) => `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/projects`;
const projectUrl = (workspaceId: string, projectId: string) => `${projectCollectionUrl(workspaceId)}/${encodeURIComponent(projectId)}`;

export async function getPersonalWorkspace(signal?: AbortSignal): Promise<PersonalWorkspace> {
  return requestJson("/api/v1/workspaces/personal", personalWorkspaceResponseSchema, { signal });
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
