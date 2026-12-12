import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export type WorkspaceActivity = { id: string; occurredAt: string; message: string };
export type ProjectActionSet = { edit: boolean; delete: boolean };

export type ProjectSummary = {
  id: string;
  name: string;
  description: string | null;
  updatedAt: string | null;
  actions: ProjectActionSet;
};

export type PersonalWorkspace = {
  id: string;
  name: string;
  description: string | null;
  createProject: boolean;
  projects: ProjectSummary[];
  activity: WorkspaceActivity[] | null;
};

export type ProjectResource = { id: string; title: string; status: string | null };
export type SavedProjectResource = { id: string; resourceType: "article" | "document" | "research" | "topic"; resourceId: string; title: string; savedAt: string | null };

export type ProjectDetail = ProjectSummary & {
  createdAt: string | null;
  relatedResearch: ProjectResource[] | null;
  relatedDocuments: ProjectResource[] | null;
  savedResources: SavedProjectResource[] | null;
  activity: WorkspaceActivity[] | null;
};

function parseActivity(value: unknown): WorkspaceActivity[] | null {
  if (!Array.isArray(value)) return null;
  const activity: WorkspaceActivity[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.message !== "string" || !item.message.trim()) return null;
    const occurredAt = validDate(item.occurredAt);
    if (!occurredAt) return null;
    activity.push({ id: item.id, occurredAt, message: item.message.trim() });
  }
  return activity;
}

function parseActions(value: unknown): ProjectActionSet | null {
  if (!isRecord(value) || typeof value.edit !== "boolean" || typeof value.delete !== "boolean") return null;
  return { edit: value.edit, delete: value.delete };
}

function parseProjectSummary(value: unknown): ProjectSummary | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id.trim() || typeof value.name !== "string" || !value.name.trim()) return null;
  const actions = parseActions(value.actions);
  if (!actions) return null;
  const updatedAt = value.updatedAt === null || value.updatedAt === undefined ? null : validDate(value.updatedAt);
  if (value.updatedAt !== null && value.updatedAt !== undefined && !updatedAt) return null;
  return { id: value.id, name: value.name.trim(), description: optionalText(value.description), updatedAt, actions };
}

export function parsePersonalWorkspace(value: unknown): PersonalWorkspace | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.workspace) || !Array.isArray(value.data.projects)) return null;
  const workspace = value.data.workspace;
  if (workspace.type !== "personal" || typeof workspace.id !== "string" || !workspace.id.trim() || typeof workspace.name !== "string" || !workspace.name.trim() || !isRecord(workspace.actions) || typeof workspace.actions.createProject !== "boolean") return null;
  const projects = value.data.projects.map(parseProjectSummary);
  if (projects.some((project) => project === null)) return null;
  const activity = value.data.activity === undefined ? null : parseActivity(value.data.activity);
  if (value.data.activity !== undefined && !activity) return null;
  return {
    id: workspace.id,
    name: workspace.name.trim(),
    description: optionalText(workspace.description),
    createProject: workspace.actions.createProject,
    projects: projects as ProjectSummary[],
    activity,
  };
}

function parseRelatedResources(value: unknown): ProjectResource[] | null | undefined {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return undefined;
  const resources: ProjectResource[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.title !== "string" || !item.title.trim()) return undefined;
    if (item.status !== undefined && item.status !== null && typeof item.status !== "string") return undefined;
    resources.push({ id: item.id, title: item.title.trim(), status: optionalText(item.status) });
  }
  return resources;
}

function parseSavedResources(value: unknown): SavedProjectResource[] | null | undefined {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) return undefined;
  const types = new Set<SavedProjectResource["resourceType"]>(["article", "document", "research", "topic"]);
  const resources: SavedProjectResource[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.resourceId !== "string" || !item.resourceId.trim() || typeof item.title !== "string" || !item.title.trim() || typeof item.resourceType !== "string" || !types.has(item.resourceType as SavedProjectResource["resourceType"])) return undefined;
    const savedAt = item.savedAt === null || item.savedAt === undefined ? null : validDate(item.savedAt);
    if (item.savedAt !== null && item.savedAt !== undefined && !savedAt) return undefined;
    resources.push({ id: item.id, resourceId: item.resourceId, resourceType: item.resourceType as SavedProjectResource["resourceType"], title: item.title.trim(), savedAt });
  }
  return resources;
}

export function parseProjectDetail(value: unknown): ProjectDetail | null {
  if (!isRecord(value) || !isRecord(value.data) || !isRecord(value.data.project)) return null;
  const project = value.data.project;
  const summary = parseProjectSummary(project);
  const createdAt = project.createdAt === null || project.createdAt === undefined ? null : validDate(project.createdAt);
  const relatedResearch = parseRelatedResources(project.relatedResearch);
  const relatedDocuments = parseRelatedResources(project.relatedDocuments);
  const savedResources = parseSavedResources(project.savedResources);
  const activity = project.activity === undefined ? null : parseActivity(project.activity);
  if (!summary || (project.createdAt !== null && project.createdAt !== undefined && !createdAt) || relatedResearch === undefined || relatedDocuments === undefined || savedResources === undefined || (project.activity !== undefined && !activity)) return null;
  return { ...summary, createdAt, relatedResearch, relatedDocuments, savedResources, activity };
}

export function parseProjectMutation(value: unknown): ProjectSummary | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  return parseProjectSummary(value.data.project);
}
