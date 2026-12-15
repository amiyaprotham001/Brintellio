"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, LoaderCircle, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { ApiError } from "@/lib/api/client";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";
import { deleteProject as deleteWorkspaceProject, getProject, updateProject } from "@/lib/workspace/client";
import type { ProjectDetail, ProjectResource, SavedProjectResource } from "@/lib/workspace/contracts";
import { ActivitySection } from "./personal-workspace";
import { ProjectForm, type ProjectDraft } from "./project-form";

function requestError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return "Your session could not be verified. Sign in again to access this project.";
  if (error instanceof ApiError && error.status === 403) return "You are not authorized to access or change this project.";
  if (error instanceof ApiError && error.status === 404) return "This project is not available in your personal workspace.";
  return "The workspace service could not complete this request.";
}

function resourceHref(resource: SavedProjectResource) {
  if (resource.resourceType === "research" && !isNavigableResearchTaskId(resource.resourceId)) return null;
  let id: string;
  try { id = encodeURIComponent(resource.resourceId); } catch { return null; }
  if (resource.resourceType === "article") return `/app/articles/${id}`;
  if (resource.resourceType === "document") return `/app/documents/${id}`;
  if (resource.resourceType === "topic") return `/app/topics/${id}`;
  if (resource.resourceType === "research") return `/app/research?taskId=${id}`;
  return null;
}

function ProjectResourceList({ title, items, emptyText }: { title: string; items: ProjectResource[] | SavedProjectResource[] | null; emptyText: string }) {
  return <section aria-label={title} className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5"><h2 className="font-editorial text-xl">{title}</h2>{items === null ? <p className="mt-3 text-sm text-muted-foreground">{title} are not available from the project service.</p> : items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p> : <ul className="mt-3 divide-y divide-border">{items.map((item) => <li key={item.id} className="py-3 first:pt-0 last:pb-0"><div className="flex flex-wrap items-start justify-between gap-2">{"resourceType" in item && resourceHref(item) ? <Link href={resourceHref(item) as string} className="break-words text-sm font-medium underline decoration-border underline-offset-4 hover:text-primary">{item.title}</Link> : <span className="break-words text-sm font-medium">{item.title}</span>}{"status" in item && item.status && <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize text-muted-foreground">{item.status.replaceAll("_", " ")}</span>}</div>{"resourceType" in item && <p className="mt-1 text-xs capitalize text-muted-foreground">Saved {item.resourceType}{item.savedAt ? ` · ${formatDiscoverDate(item.savedAt)}` : ""}</p>}</li>)}</ul>}</section>;
}

export function ProjectDetailView({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [draft, setDraft] = useState<ProjectDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [projectMessage, setProjectMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const projectDirty = Boolean(draft && project && (draft.name.trim() !== project.name || draft.description.trim() !== (project.description ?? "").trim()));

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setProject(null);
    setLoadError("");
    void (async () => {
      try {
        if (!workspaceId.trim()) throw new ApiError("Missing workspace identifier.", 404, "PROJECT_NOT_FOUND");
        const detail = await getProject(workspaceId, projectId, controller.signal);
        if (controller.signal.aborted) return;
        setProject(detail);
        setNeedsRefresh(false);
        setDeleteError("");
        setStatus("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof ApiError ? requestError(error) : "The project could not be loaded from your personal workspace.");
        setStatus("error");
      }
    })();
    return () => controller.abort();
  }, [workspaceId, projectId, refreshKey]);

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || needsRefresh || !workspaceId || !project?.actions.edit || !draft) return;
    if (!draft.name.trim()) {
      setFormError("Enter a project name.");
      return;
    }
    if (draft.name.trim().length > 80 || draft.description.trim().length > 500) {
      setFormError("Project names are limited to 80 characters and descriptions to 500 characters.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      const updated = await updateProject(workspaceId, project.id, { name: draft.name, description: draft.description || null });
      setProject((current) => current ? { ...current, ...updated } : current);
      setDraft(null);
      setProjectMessage("Project changes saved and confirmed by the workspace service.");
    } catch (error) {
      setNeedsRefresh(true);
      setFormError(`${requestError(error)} The result could not be confirmed. Cancel editing and reload the project to check its current state.`);
    } finally {
      setSaving(false);
    }
  }

  async function deleteProject() {
    if (deleting || needsRefresh || !workspaceId || !project?.actions.delete) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteWorkspaceProject(workspaceId, project.id);
      setDeleted(true);
    } catch (error) {
      setNeedsRefresh(true);
      setDeleteError(`${requestError(error)} The result could not be confirmed. Reload the project or return to the workspace to check its current state.`);
    } finally {
      setDeleting(false);
    }
  }

  if (deleted) return <div className="page-container py-8 sm:py-10"><PageHeader eyebrow="Personal workspace" title="Project deleted" description="The backend confirmed this project was removed." /><Button asChild variant="outline" className="mt-6"><Link href="/app/workspace"><ArrowLeft aria-hidden="true" />Back to workspace</Link></Button></div>;

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Personal workspace · Project" title={project?.name ?? "Project"} description="Project data and related resources are loaded from your authenticated personal workspace." actions={<Button asChild variant="outline"><Link href="/app/workspace"><ArrowLeft aria-hidden="true" />All projects</Link></Button>} />
    {status === "loading" && <p role="status" className="mt-6 rounded-lg border border-border px-4 py-8 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading project details...</p>}
    {status === "error" && <div role="alert" className="mt-6 rounded-xl border border-border px-4 py-7 text-center"><p className="text-sm">{loadError}</p><p className="mt-2 text-xs text-muted-foreground">Access is checked against the authenticated personal workspace.</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw aria-hidden="true" />Retry project</Button></div>}
    {status === "ready" && project && <>
      <section aria-label="Project overview" className="mt-7 rounded-xl border border-border bg-card p-5 shadow-soft sm:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Personal project</p><h2 className="mt-2 break-words font-editorial text-2xl tracking-tight sm:text-3xl">{project.name}</h2>{project.description ? <p className="mt-3 max-w-reading whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{project.description}</p> : <p className="mt-3 text-sm text-muted-foreground">No project description was provided.</p>}<p className="mt-4 text-xs text-muted-foreground">{project.createdAt ? `Created ${formatDiscoverDate(project.createdAt)}` : "Creation date not provided"}{project.updatedAt ? ` · Updated ${formatDiscoverDate(project.updatedAt)}` : ""}</p></div><div className="flex flex-wrap gap-2">{project.actions.edit && !draft && <Button type="button" variant="outline" disabled={deleting || needsRefresh} onClick={() => { setProjectMessage(""); setFormError(""); setDraft({ name: project.name, description: project.description ?? "" }); }}><Pencil aria-hidden="true" />Edit project</Button>}{project.actions.delete && <ConfirmationDialog trigger={<Button type="button" variant="destructive" disabled={deleting || needsRefresh || draft !== null}><Trash2 aria-hidden="true" />Delete project</Button>} title="Delete this project?" description="This requests removal of the project from your personal workspace. The removal will be shown only after the service confirms deletion." confirmLabel="Delete project" onConfirm={() => void deleteProject()} />}</div></div>
        {(!project.actions.edit || !project.actions.delete) && <p className="mt-4 text-sm text-muted-foreground">{!project.actions.edit && !project.actions.delete ? "Editing and deletion are not available for this project." : !project.actions.edit ? "Editing is not available for this project." : "Deletion is not available for this project."}</p>}
        {projectMessage && <p role="status" className="mt-4 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">{projectMessage}</p>}
        {draft && <div className="mt-6"><ProjectForm draft={draft} busy={saving} error={formError} canSubmit={projectDirty && !needsRefresh} submitLabel={saving ? "Saving project..." : "Save changes"} onChange={(nextDraft) => { setDraft(nextDraft); if (!needsRefresh) setFormError(""); }} onSubmit={(event) => void saveProject(event)} onCancel={() => { setDraft(null); setFormError(""); }} /></div>}
        {deleteError && <p role="alert" className="mt-4 text-sm text-destructive">{deleteError}</p>}
        {needsRefresh && <Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}><RefreshCw aria-hidden="true" />Reload project</Button>}
      </section>

      <div className="mt-8 grid gap-4 xl:grid-cols-2"><ProjectResourceList title="Related research" items={project.relatedResearch} emptyText="No research items were returned for this project." /><ProjectResourceList title="Related documents" items={project.relatedDocuments} emptyText="No documents were returned for this project." /><ProjectResourceList title="Saved resources" items={project.savedResources} emptyText="No saved resources were returned for this project." /></div>
      <ActivitySection activity={project.activity} title="Project activity" />
    </>}
  </div>;
}
