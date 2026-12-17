import { createRoute, z } from "@hono/zod-openapi";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import type { AppConfig } from "./config.js";
import { supabaseRestRequest } from "./supabase-rest.js";
import type { AppEnv } from "./types.js";

const idSchema = z.string().uuid();
const emptyQuerySchema = z.object({}).strict();
const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional(),
}).strict();
const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const projectSummarySchema = z.object({
  id: idSchema,
  name: z.string(),
  description: z.string().nullable(),
  updatedAt: z.string(),
  actions: z.object({ edit: z.literal(true), delete: z.literal(true) }),
}).strict();
const projectDetailSchema = projectSummarySchema.extend({ createdAt: z.string() });
const workspaceSchema = z.object({
  id: idSchema,
  name: z.string(),
  description: z.string().nullable(),
  type: z.literal("personal"),
  actions: z.object({ createProject: z.literal(true) }),
}).strict();
const personalWorkspaceSchema = z.object({
  data: z.object({ workspace: workspaceSchema, projects: z.array(projectSummarySchema) }).strict(),
}).strict();
const projectListSchema = z.object({
  data: z.array(projectSummarySchema),
  page: z.object({ nextCursor: z.null() }),
}).strict();
const projectDetailResponseSchema = z.object({ data: z.object({ project: projectDetailSchema }) });
const projectMutationResponseSchema = z.object({ data: z.object({ project: projectSummarySchema }) });
const errorResponseSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }) });
const workspaceParams = z.object({ workspaceId: idSchema }).strict();
const projectParams = workspaceParams.extend({ projectId: idSchema });

const response = (description: string, schema: z.ZodType) => ({
  description,
  content: { "application/json": { schema } },
});

const personalRoute = createRoute({
  method: "get",
  path: "/api/v1/workspaces/personal",
  request: { query: emptyQuerySchema },
  security: [{ bearerAuth: [] }],
  responses: { 200: response("The authenticated user's personal workspace and projects.", personalWorkspaceSchema), 400: response("Invalid request.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Personal workspace not found.", errorResponseSchema), 503: response("Authentication or data service unavailable.", errorResponseSchema) },
});

const listProjectsRoute = createRoute({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects",
  request: { params: workspaceParams, query: emptyQuerySchema },
  security: [{ bearerAuth: [] }],
  responses: { 200: response("Projects in the authenticated owner's personal workspace.", projectListSchema), 400: response("Invalid workspace identifier.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Workspace not found.", errorResponseSchema), 503: response("Data service unavailable.", errorResponseSchema) },
});

const createProjectRoute = createRoute({
  method: "post",
  path: "/api/v1/workspaces/{workspaceId}/projects",
  request: {
    params: workspaceParams,
    query: emptyQuerySchema,
    body: { content: { "application/json": { schema: createProjectSchema } } },
  },
  security: [{ bearerAuth: [] }],
  responses: { 201: response("Project created.", projectMutationResponseSchema), 400: response("Invalid request.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Workspace not found.", errorResponseSchema), 413: response("Request body exceeds the configured limit.", errorResponseSchema), 503: response("Data service unavailable.", errorResponseSchema) },
});

const getProjectRoute = createRoute({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  request: { params: projectParams, query: emptyQuerySchema },
  security: [{ bearerAuth: [] }],
  responses: { 200: response("Project detail.", projectDetailResponseSchema), 400: response("Invalid identifier.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Project not found.", errorResponseSchema), 503: response("Data service unavailable.", errorResponseSchema) },
});

const updateProjectRoute = createRoute({
  method: "patch",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  request: {
    params: projectParams,
    query: emptyQuerySchema,
    body: { content: { "application/json": { schema: updateProjectSchema } } },
  },
  security: [{ bearerAuth: [] }],
  responses: { 200: response("Project updated.", projectMutationResponseSchema), 400: response("Invalid request.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Project not found.", errorResponseSchema), 413: response("Request body exceeds the configured limit.", errorResponseSchema), 503: response("Data service unavailable.", errorResponseSchema) },
});

const deleteProjectRoute = createRoute({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  request: { params: projectParams, query: emptyQuerySchema },
  security: [{ bearerAuth: [] }],
  responses: { 204: { description: "Project deleted." }, 400: response("Invalid identifier.", errorResponseSchema), 401: response("Missing or invalid bearer token.", errorResponseSchema), 403: response("Database authorization denied.", errorResponseSchema), 404: response("Project not found.", errorResponseSchema), 503: response("Data service unavailable.", errorResponseSchema) },
});

const workspaceRowSchema = z.object({ id: idSchema, name: z.string(), description: z.string().nullable() });
const projectRowSchema = z.object({
  id: idSchema,
  name: z.string(),
  description: z.string().nullable(),
  updated_at: z.string(),
  created_at: z.string().optional(),
});

function apiError<Status extends 400 | 401 | 403 | 404 | 413 | 503>(context: Context<AppEnv>, status: Status, code: string, message: string) {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status);
}

function restError(context: Context<AppEnv>, result: { status: number }, code: string, message: string) {
  if (result.status === 401) return apiError(context, 401, "UNAUTHENTICATED", "A valid bearer token is required.");
  if (result.status === 403) return apiError(context, 403, "ACCESS_DENIED", "The requested operation is not allowed.");
  return apiError(context, 503, code, message);
}

function summarizeProject(project: z.infer<typeof projectRowSchema>) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    updatedAt: project.updated_at,
    actions: { edit: true as const, delete: true as const },
  };
}

async function loadOwnedWorkspace(context: Context<AppEnv>, config: AppConfig, token: string, fetcher: typeof fetch, id?: string) {
  const result = await supabaseRestRequest(config, token, "personal_workspaces", {
    select: "id,name,description",
    owner_id: `eq.${context.get("actor").id}`,
    ...(id ? { id: `eq.${id}` } : {}),
    limit: "1",
  }, {}, fetcher);

  if (!result.ok) return { workspace: null, error: restError(context, result, "WORKSPACE_READ_FAILED", "Workspace data could not be loaded.") };
  const parsed = z.array(workspaceRowSchema).safeParse(result.data);
  if (!parsed.success) return { workspace: null, error: apiError(context, 503, "WORKSPACE_READ_FAILED", "Workspace data could not be loaded.") };
  const workspace = parsed.data[0];
  return workspace
    ? { workspace, error: null }
    : { workspace: null, error: apiError(context, 404, "WORKSPACE_NOT_FOUND", "Personal workspace was not found.") };
}

function getAccessToken(context: Context<AppEnv>) {
  return /^Bearer\s+([^\s]+)$/i.exec(context.req.header("authorization") ?? "")?.[1] ?? "";
}

export function registerWorkspaceRoutes(
  app: OpenAPIHono<AppEnv>,
  config: AppConfig,
  fetcher: typeof fetch,
  verifier?: TokenVerifier,
) {
  app.use("/api/v1/workspaces/*", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));

  app.openapi(personalRoute, async (context) => {
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher);
    if (error || !workspace) return error;
    const projects = await supabaseRestRequest(config, token, "projects", {
      select: "id,name,description,updated_at",
      workspace_id: `eq.${workspace.id}`,
      order: "updated_at.desc,id.desc",
    }, {}, fetcher);
    if (!projects.ok) return restError(context, projects, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
    const parsed = z.array(projectRowSchema).safeParse(projects.data);
    if (!parsed.success) return apiError(context, 503, "PROJECTS_READ_FAILED", "Projects could not be loaded.");

    return context.json({ data: {
      workspace: { ...workspace, type: "personal" as const, actions: { createProject: true as const } },
      projects: parsed.data.map(summarizeProject),
    } }, 200);
  });

  app.openapi(listProjectsRoute, async (context) => {
    const { workspaceId } = context.req.valid("param");
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher, workspaceId);
    if (error || !workspace) return error;
    const result = await supabaseRestRequest(config, token, "projects", {
      select: "id,name,description,updated_at",
      workspace_id: `eq.${workspace.id}`,
      order: "updated_at.desc,id.desc",
    }, {}, fetcher);
    if (!result.ok) return restError(context, result, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
    const parsed = z.array(projectRowSchema).safeParse(result.data);
    if (!parsed.success) return apiError(context, 503, "PROJECTS_READ_FAILED", "Projects could not be loaded.");
    return context.json({ data: parsed.data.map(summarizeProject), page: { nextCursor: null } }, 200);
  });

  app.openapi(createProjectRoute, async (context) => {
    const { workspaceId } = context.req.valid("param");
    const body = context.req.valid("json");
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher, workspaceId);
    if (error || !workspace) return error;
    const result = await supabaseRestRequest(config, token, "projects", { select: "id,name,description,updated_at" }, {
      method: "POST",
      body: { workspace_id: workspace.id, name: body.name, description: body.description || null },
      returnRepresentation: true,
    }, fetcher);
    if (!result.ok) return restError(context, result, "PROJECT_CREATE_FAILED", "Project could not be created.");
    const parsed = z.array(projectRowSchema).safeParse(result.data);
    if (!parsed.success || !parsed.data[0]) return apiError(context, 503, "PROJECT_CREATE_FAILED", "Project could not be created.");
    return context.json({ data: { project: summarizeProject(parsed.data[0]) } }, 201);
  });

  app.openapi(getProjectRoute, async (context) => {
    const { workspaceId, projectId } = context.req.valid("param");
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher, workspaceId);
    if (error || !workspace) return error;
    const result = await supabaseRestRequest(config, token, "projects", {
      select: "id,name,description,created_at,updated_at",
      workspace_id: `eq.${workspace.id}`,
      id: `eq.${projectId}`,
      limit: "1",
    }, {}, fetcher);
    if (!result.ok) return restError(context, result, "PROJECT_READ_FAILED", "Project data could not be loaded.");
    const parsed = z.array(projectRowSchema).safeParse(result.data);
    const project = parsed.success ? parsed.data[0] : undefined;
    if (!project) return apiError(context, 404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return context.json({ data: { project: { ...summarizeProject(project), createdAt: project.created_at ?? project.updated_at } } }, 200);
  });

  app.openapi(updateProjectRoute, async (context) => {
    const { workspaceId, projectId } = context.req.valid("param");
    const body = context.req.valid("json");
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher, workspaceId);
    if (error || !workspace) return error;
    const result = await supabaseRestRequest(config, token, "projects", {
      select: "id,name,description,updated_at",
      workspace_id: `eq.${workspace.id}`,
      id: `eq.${projectId}`,
    }, { method: "PATCH", body, returnRepresentation: true }, fetcher);
    if (!result.ok) return restError(context, result, "PROJECT_UPDATE_FAILED", "Project could not be updated.");
    const parsed = z.array(projectRowSchema).safeParse(result.data);
    if (!parsed.success) return apiError(context, 503, "PROJECT_UPDATE_FAILED", "Project could not be updated.");
    const project = parsed.data[0];
    if (!project) return apiError(context, 404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return context.json({ data: { project: summarizeProject(project) } }, 200);
  });

  app.openapi(deleteProjectRoute, async (context) => {
    const { workspaceId, projectId } = context.req.valid("param");
    const token = getAccessToken(context);
    const { workspace, error } = await loadOwnedWorkspace(context, config, token, fetcher, workspaceId);
    if (error || !workspace) return error;
    const result = await supabaseRestRequest(config, token, "projects", {
      select: "id",
      workspace_id: `eq.${workspace.id}`,
      id: `eq.${projectId}`,
    }, { method: "DELETE", returnRepresentation: true }, fetcher);
    if (!result.ok) return restError(context, result, "PROJECT_DELETE_FAILED", "Project could not be deleted.");
    const parsed = z.array(z.object({ id: idSchema })).safeParse(result.data);
    if (!parsed.success) return apiError(context, 503, "PROJECT_DELETE_FAILED", "Project could not be deleted.");
    if (!parsed.data[0]) return apiError(context, 404, "PROJECT_NOT_FOUND", "Project was not found in this personal workspace.");
    return context.body(null, 204);
  });
}
