import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type ProjectDraft = { name: string; description: string };

export function ProjectForm({ draft, busy, error, submitLabel, canSubmit = true, onChange, onSubmit, onCancel }: {
  draft: ProjectDraft;
  busy: boolean;
  error: string;
  submitLabel: string;
  canSubmit?: boolean;
  onChange: (draft: ProjectDraft) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const nameInvalid = error.startsWith("Enter a project name") || error.includes("Project names");
  const descriptionInvalid = error.includes("Descriptions") || error.includes("descriptions to 500");
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (nameInvalid) nameRef.current?.focus();
    else if (descriptionInvalid) descriptionRef.current?.focus();
  }, [error, nameInvalid, descriptionInvalid]);
  return <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6">
    <label className="block space-y-1.5"><span className="text-sm font-medium">Project name <span className="text-destructive">*</span></span><Input ref={nameRef} disabled={busy} required aria-label="Project name" aria-invalid={nameInvalid || undefined} aria-describedby={nameInvalid ? "project-name-help project-form-error" : "project-name-help"} maxLength={80} value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} placeholder="Give this project a clear name" /><span id="project-name-help" className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Use a name you can find later.</span><span className="shrink-0 tabular-nums">{draft.name.length}/80</span></span></label>
    <label className="block space-y-1.5"><span className="text-sm font-medium">Description <span className="font-normal text-muted-foreground">· optional</span></span><Textarea ref={descriptionRef} disabled={busy} aria-label="Project description" aria-invalid={descriptionInvalid || undefined} aria-describedby={descriptionInvalid ? "project-description-help project-form-error" : "project-description-help"} maxLength={500} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} placeholder="What are you researching or organizing?" className="min-h-28 resize-y leading-relaxed" /><span id="project-description-help" className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Describe the project&apos;s purpose or scope.</span><span className="shrink-0 tabular-nums">{draft.description.length}/500</span></span></label>
    {error && <p id="project-form-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
    <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button><Button type="submit" disabled={busy || !canSubmit}>{submitLabel}</Button></div>
  </form>;
}
