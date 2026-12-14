import { z } from "zod";
import { validDate } from "@/lib/discover/contracts";

export function isSafeWorkspaceId(value: string) {
  if (!value.trim() || value !== value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
}

const idSchema = z.string().refine(isSafeWorkspaceId);
const displayTextSchema = z.string().trim().min(1);
const nullableTextSchema = z.preprocess(
  (value) => value ?? null,
  z.string().trim().transform((value) => value || null).nullable(),
);
const nullableDateSchema = z.preprocess(
  (value) => value ?? null,
  z.string().refine((value) => validDate(value) !== null).nullable(),
);
const dateSchema = z.string().refine((value) => validDate(value) !== null);

export const projectCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
}).strict();

export const projectUpdateRequestSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const projectActionSchema = z.object({ edit: z.boolean(), delete: z.boolean() });

export const projectSummarySchema = z.object({
  id: idSchema,
  name: displayTextSchema,
  description: nullableTextSchema,
  updatedAt: nullableDateSchema,
  actions: projectActionSchema,
});

const workspaceActivitySchema = z.object({
  id: idSchema,
  occurredAt: dateSchema,
  message: displayTextSchema,
});

const optionalActivitySchema = z.preprocess(
  (value) => value ?? null,
  z.array(workspaceActivitySchema).nullable(),
);

const workspaceDtoSchema = z.object({
  id: idSchema,
  name: displayTextSchema,
  description: nullableTextSchema,
  type: z.literal("personal"),
  actions: z.object({ createProject: z.boolean() }),
});

export const personalWorkspaceResponseSchema = z.object({
  data: z.object({
    workspace: workspaceDtoSchema,
    projects: z.array(projectSummarySchema),
    activity: optionalActivitySchema.optional(),
  }),
}).transform(({ data }) => ({
  id: data.workspace.id,
  name: data.workspace.name,
  description: data.workspace.description,
  createProject: data.workspace.actions.createProject,
  projects: data.projects,
  activity: data.activity ?? null,
}));

const resourceSchema = z.object({
  id: idSchema,
  title: displayTextSchema,
  status: nullableTextSchema,
});

const savedResourceSchema = z.object({
  id: idSchema,
  resourceType: z.enum(["article", "document", "research", "topic"]),
  resourceId: idSchema,
  title: displayTextSchema,
  savedAt: nullableDateSchema,
});

const nullableArraySchema = <T extends z.ZodType>(schema: T) => z.preprocess(
  (value) => value ?? null,
  z.array(schema).nullable(),
);

const projectDtoSchema = projectSummarySchema.extend({
  createdAt: nullableDateSchema,
  relatedResearch: nullableArraySchema(resourceSchema),
  relatedDocuments: nullableArraySchema(resourceSchema),
  savedResources: nullableArraySchema(savedResourceSchema),
  activity: optionalActivitySchema,
});

export const projectDetailResponseSchema = z.object({
  data: z.object({ project: projectDtoSchema }),
}).transform(({ data }) => data.project);

export const projectMutationResponseSchema = z.object({
  data: z.object({ project: projectSummarySchema }),
}).transform(({ data }) => data.project);

export type WorkspaceActivity = z.infer<typeof workspaceActivitySchema>;
export type ProjectSummary = z.infer<typeof projectSummarySchema>;
export type PersonalWorkspace = z.infer<typeof personalWorkspaceResponseSchema>;
export type ProjectResource = z.infer<typeof resourceSchema>;
export type SavedProjectResource = z.infer<typeof savedResourceSchema>;
export type ProjectDetail = z.infer<typeof projectDtoSchema>;

export function parsePersonalWorkspace(value: unknown): PersonalWorkspace | null {
  const result = personalWorkspaceResponseSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function parseProjectDetail(value: unknown): ProjectDetail | null {
  const result = projectDetailResponseSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function parseProjectMutation(value: unknown): ProjectSummary | null {
  const result = projectMutationResponseSchema.safeParse(value);
  return result.success ? result.data : null;
}
