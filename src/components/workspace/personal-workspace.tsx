"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import { parsePersonalWorkspace, parseProjectMutation, type PersonalWorkspace as PersonalWorkspaceData, type ProjectSummary } from "@/lib/workspace/contracts";
import { ProjectForm, type ProjectDraft } from "./project-form";

const emptyDraft: ProjectDraft = { name: "", description: "" };

function validateProject(draft: ProjectDraft) {
  if (!draft.name.trim()) return "Enter a project name.";
  if (draft.name.trim().length > 80) return "Project names must be 80 characters or fewer.";
  if (draft.description.trim().length > 500) return "Descriptions must be 500 characters or fewer.";
  return "";
}

function requestError(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again to access your workspace.";
  if (status === 403) return "You are not authorized to make this project change.";
  if (status === 404) return "Your personal workspace or project service is unavailable.";
  return "The workspace service could not complete this request.";
}

function ProjectCard({ project, workspaceId }: { project: ProjectSummary; workspaceId: string }) {
  const href = `/app/workspace/projects/${encodeURIComponent(project.id)}?workspaceId=${encodeURIComponent(workspaceId)}`;
  return <li><article className="h-full rounded-xl border border-border bg-card p-4 shadow-soft transition-[border-color,box-shadow] duration-fast hover:border-primary/30 hover:shadow-popover motion-reduce:transition-none sm:p-5"><h3 className="break-words font-editorial text-xl"><Link className="underline decoration-border underline-offset-4 hover:text-primary" href={href}>{project.name}</Link></h3>{project.description && <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{project.description}</p>}<div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{project.updatedAt ? `Updated ${formatDiscoverDate(project.updatedAt)}` : "Update date not provided"}</span><Link className="font-medium text-primary underline underline-offset-4" href={href}>Open project</Link></div></article></li>;
}

export function ActivitySection({ activity, title }: { activity: PersonalWorkspaceData["activity"]; title: string }) {
  return <section aria-label={title} className="mt-9 border-t border-border pt-7"><h2 className="font-editorial text-2xl tracking-tight">{title}</h2>{activity === null ? <p className="mt-3 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">Activity is not available from the workspace service.</p> : activity.length === 0 ? <p className="mt-3 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">No activity was returned for this workspace.</p> : <ol className="mt-4 divide-y divide-border rounded-xl border border-border bg-card px-4 shadow-soft sm:px-5">{activity.map((item) => <li key={item.id} className="py-4"><p className="text-sm">{item.message}</p><p className="mt-1 text-xs text-muted-foreground">{formatDiscoverDate(item.occurredAt)}</p></li>)}</ol>}</section>;
}

export function PersonalWorkspace() {
  const [workspace, setWorkspace] = useState<PersonalWorkspaceData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [draft, setDraft] = useState<ProjectDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [projectMessage, setProjectMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setWorkspace(null);
    setLoadError("");
    void fetch("/api/v1/workspaces/personal", { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parsePersonalWorkspace(await response.json());
        if (!parsed) throw new Error("response");
        setWorkspace(parsed);
        setStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        setLoadError(reason === "401" ? requestError(401) : reason === "404" ? "Your personal workspace is not available from the backend." : "The personal workspace could not be loaded. No projects are fabricated.");
        setStatus("error");
      });
    return () => controller.abort();
  }, [refreshKey]);

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !workspace?.createProject || !draft) return;
    const validationError = validateProject(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      const response = await fetch(`/api/v1/workspaces/${encodeURIComponent(workspace.id)}/projects`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name: draft.name.trim(), description: draft.description.trim() || undefined }),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== 201) throw new Error("response");
      const project = parseProjectMutation(await response.json());
      if (!project) throw new Error("response");
      setWorkspace((current) => current ? { ...current, projects: [project, ...current.projects] } : current);
      setDraft(null);
      setProjectMessage("Project created and confirmed by the workspace service.");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      const statusCode = Number(reason);
      setFormError(reason === "response" ? "The service did not confirm a saved project. No project was added." : `${requestError(statusCode)} No project was added.`);
    } finally {
      setSaving(false);
    }
  }

  function startCreate() {
    setProjectMessage("");
    setFormError("");
    setDraft({ ...emptyDraft });
  }

  function refreshWorkspace() {
    setProjectMessage("");
    setRefreshKey((value) => value + 1);
  }

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Your space" title="Personal workspace" description="A private space for your research and projects. Team and organization workspaces are separate and are not shown here." actions={<Button type="button" variant="outline" disabled={status === "loading" || saving || draft !== null} onClick={refreshWorkspace}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />}Refresh workspace</Button>} />

    {status === "loading" && <p role="status" className="mt-6 rounded-xl border border-border px-4 py-8 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading your personal workspace...</p>}
    {status === "error" && <div role="alert" className="mt-6 rounded-xl border border-border px-4 py-8 text-center"><p className="text-sm">{loadError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/workspaces/personal. Project data is owner-scoped by the server.</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}>Retry workspace</Button></div>}

    {status === "ready" && workspace && <>
      <section aria-label="Personal workspace overview" className="mt-7 rounded-xl border border-border bg-card p-5 shadow-soft sm:p-7"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Personal workspace</p><h2 className="mt-2 break-words font-editorial text-2xl tracking-tight sm:text-3xl">{workspace.name}</h2>{workspace.description && <p className="mt-3 max-w-reading whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{workspace.description}</p>}</div><div className="shrink-0 rounded-md border border-border px-4 py-3 text-center"><p className="text-2xl font-semibold tabular-nums">{workspace.projects.length}</p><p className="text-xs text-muted-foreground">{workspace.projects.length === 1 ? "Project" : "Projects"}</p></div></div></section>

      <section aria-labelledby="personal-projects-title" className="mt-9"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 id="personal-projects-title" className="font-editorial text-2xl tracking-tight">Projects</h2><p className="mt-1 text-sm text-muted-foreground">Only projects returned for your personal workspace are listed.</p></div>{workspace.createProject && !draft && <Button type="button" onClick={startCreate}><Plus aria-hidden="true" />Create project</Button>}</div>
        {projectMessage && <p role="status" className="mb-4 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">{projectMessage}</p>}
        {draft && <div className="mb-4"><ProjectForm draft={draft} busy={saving} error={formError} submitLabel={saving ? "Creating project..." : "Create project"} onChange={(nextDraft) => { setDraft(nextDraft); setFormError(""); }} onSubmit={(event) => void createProject(event)} onCancel={() => { setDraft(null); setFormError(""); }} /></div>}
        {workspace.projects.length === 0 ? (
          <div className="rounded-xl border border-border bg-muted/20 px-5 py-8 text-center">
            <h3 className="font-editorial text-lg">No projects in your personal workspace</h3>
            <p className="mt-2 text-sm text-muted-foreground">Projects appear here only after the backend returns them.</p>
            {workspace.createProject && !draft && <Button type="button" variant="outline" className="mt-4" onClick={startCreate}><Plus aria-hidden="true" />Create your first project</Button>}
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {workspace.projects.map((project) => <ProjectCard key={project.id} project={project} workspaceId={workspace.id} />)}
          </ul>
        )}
      </section>

      <ActivitySection activity={workspace.activity} title="Workspace activity" />
    </>}
  </div>;
}
