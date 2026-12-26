"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookMarked, FileText, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { Textarea } from "@/components/ui/textarea";
import { formatDiscoverDate, isRecord } from "@/lib/discover/contracts";
import { annotationListUrl, annotationResourceSearchUrl, parseAnnotationLibrary, parseAnnotationMutation, parseAnnotationResourceResults, type Annotation, type AnnotationCollection, type AnnotationKind, type AnnotationResource, type AnnotationResourceType, type AnnotationSourceReference } from "@/lib/annotations/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";

type NotesHighlightsProps = { initialResource?: { type: AnnotationResourceType; id: string }; initialReference?: AnnotationSourceReference };
type Filters = { query: string; kind: string; resourceType: string; collectionId: string; sort: string };
type Draft = { id: string | null; kind: AnnotationKind; title: string; body: string; highlightedText: string; resource: AnnotationResource | null; sourceReference: AnnotationSourceReference | null; collectionId: string };
type LoadState = "loading" | "ready" | "error";

const emptyFilters: Filters = { query: "", kind: "all", resourceType: "all", collectionId: "all", sort: "recent" };

function errorCode(status: number) {
  if (status === 401) return "session";
  if (status === 403) return "denied";
  if (status === 404) return "unavailable";
  if (status === 422) return "resource-unavailable";
  return "request";
}

function serviceError(error: unknown, mutation = false) {
  const reason = error instanceof Error ? error.message : "request";
  const detail = reason === "session" ? "Your session could not be verified. Sign in again."
    : reason === "denied" ? "You do not have permission to access this annotation request."
    : reason === "unavailable" ? "The notes and highlights service or requested resource is unavailable."
    : reason === "resource-unavailable" ? "That resource type is unavailable for annotations."
    : reason === "response" ? "The annotation service returned incomplete or invalid data."
    : "The annotation request could not be completed.";
  return mutation ? `${detail} The outcome could not be confirmed. Refresh the list and check before retrying.` : detail;
}

function sourceHref(resource: AnnotationResource) {
  const id = encodeURIComponent(resource.id);
  if (resource.type === "article") return `/app/articles/${id}`;
  if (resource.type === "document") return `/app/documents/${id}`;
  if (resource.type === "topic") return `/app/topics/${id}`;
  return `/app/research?taskId=${id}`;
}

function referenceLabel(reference: AnnotationSourceReference | null) {
  if (!reference) return "Source location not provided";
  const page = reference.pageNumber === null ? null : `Page ${reference.pageNumber}`;
  return [page, reference.pageReference === page ? null : reference.pageReference, reference.locator].filter(Boolean).join(" · ") || "Source location not provided";
}

function referencesEqual(left: AnnotationSourceReference | null, right: AnnotationSourceReference | null) {
  return left?.pageNumber === right?.pageNumber && left?.pageReference === right?.pageReference && left?.locator === right?.locator;
}

function preservesSubmittedReference(submitted: AnnotationSourceReference | null, returned: AnnotationSourceReference | null) {
  if (!submitted) return true;
  if (!returned) return false;
  return (submitted.pageNumber === null || returned.pageNumber === submitted.pageNumber)
    && (submitted.pageReference === null || returned.pageReference === submitted.pageReference)
    && (submitted.locator === null || returned.locator === submitted.locator);
}

function parseCreateResourceResponse(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.data)) return null;
  const parsed = parseAnnotationResourceResults({ data: value.data, page: value.page });
  return parsed;
}

function DraftEditor({
  draft,
  setDraft,
  editing,
  collections,
  canAssociate,
  initialResource,
  onFindResources,
  resources,
  resourceQuery,
  setResourceQuery,
  resourceType,
  setResourceType,
  resourceStatus,
  resourceError,
  fieldErrors,
  busy,
  onSubmit,
  onCancel,
}: {
  draft: Draft;
  setDraft: (updater: (current: Draft) => Draft) => void;
  editing: boolean;
  collections: AnnotationCollection[];
  canAssociate: boolean;
  initialResource?: NotesHighlightsProps["initialResource"];
  onFindResources: (event: FormEvent<HTMLFormElement>) => void;
  resources: AnnotationResource[];
  resourceQuery: string;
  setResourceQuery: (value: string) => void;
  resourceType: AnnotationResourceType;
  setResourceType: (value: AnnotationResourceType) => void;
  resourceStatus: LoadState | "idle";
  resourceError: string;
  fieldErrors: Record<string, string>;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const isHighlight = draft.kind === "highlight";
  return <div role="group" aria-label={editing ? "Edit annotation form" : `Create ${draft.kind} form`} className="space-y-4">
    {!editing && <div className="space-y-3 rounded-md border border-border bg-muted/20 p-3 sm:p-4">
      <p className="text-sm font-medium">Related source</p>
      <form onSubmit={onFindResources} className="grid gap-2 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
        <label className="sr-only" htmlFor="annotation-resource-type">Source type</label>
        <select id="annotation-resource-type" value={resourceType} onChange={(event) => setResourceType(event.target.value as AnnotationResourceType)} className="h-10 rounded-md border border-input bg-background px-3 text-sm"><option value="article">Article</option><option value="research">Research report</option><option value="document">Document</option><option value="topic">Topic</option></select>
        <label className="sr-only" htmlFor="annotation-resource-search">Search accessible sources</label>
        <Input id="annotation-resource-search" value={resourceQuery} maxLength={200} onChange={(event) => setResourceQuery(event.target.value)} aria-invalid={Boolean(fieldErrors.resource && !draft.resource) || undefined} aria-describedby={fieldErrors.resource && !draft.resource ? "annotation-resource-error" : undefined} placeholder={initialResource?.id ?? "Search your accessible knowledge resources"} />
        <Button type="submit" variant="outline" disabled={resourceStatus === "loading"}>{resourceStatus === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Search aria-hidden="true" />}Find source</Button>
      </form>
       <p className="text-xs leading-relaxed text-muted-foreground">Only resources returned as accessible by the service can be selected.</p>
      {resourceError && <p role="alert" className="text-sm text-destructive">{resourceError}</p>}
      {resourceStatus === "ready" && resources.length === 0 && <p role="status" className="text-sm text-muted-foreground">No accessible sources matched this search.</p>}
       {resources.length > 0 && <div role="group" aria-label="Accessible sources" aria-describedby={fieldErrors.resource && !draft.resource ? "annotation-resource-error" : undefined}><ul className="max-h-44 space-y-1 overflow-y-auto">{resources.map((resource) => <li key={`${resource.type}-${resource.id}`}><button type="button" aria-pressed={draft.resource?.id === resource.id && draft.resource.type === resource.type} onClick={() => setDraft((current) => ({ ...current, resource, sourceReference: (current.resource ? current.resource.id === resource.id && current.resource.type === resource.type : !initialResource || (initialResource.id === resource.id && initialResource.type === resource.type)) ? current.sourceReference : null }))} className="flex w-full items-start gap-2 rounded-md border border-border bg-background p-2.5 text-left text-sm hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block break-words font-medium">{resource.title}</span><span className="mt-0.5 block text-xs capitalize text-muted-foreground">{resource.type}</span></span><span className="sr-only">{draft.resource?.id === resource.id && draft.resource.type === resource.type ? "Selected" : "Select source"}</span></button></li>)}</ul>{fieldErrors.resource && !draft.resource && <p id="annotation-resource-error" role="alert" className="mt-2 text-sm text-destructive">{fieldErrors.resource}</p>}</div>}
       {draft.resource && <p role="status" className="text-xs text-primary">Selected source: {draft.resource.title}</p>}
       {fieldErrors.resource && !draft.resource && resources.length === 0 && <p id="annotation-resource-error" role="alert" className="text-sm text-destructive">{fieldErrors.resource}</p>}
    </div>}

    {editing && draft.resource && <section aria-label="Original source reference" className="rounded-md border border-border bg-muted/20 p-3 sm:p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Related source · unchanged</p><Link href={sourceHref(draft.resource)} className="mt-1 inline-block break-words text-sm font-medium underline decoration-border underline-offset-4">{draft.resource.title}</Link><p className="mt-1 text-xs text-muted-foreground">{referenceLabel(draft.sourceReference)}</p>{draft.highlightedText && <blockquote className="mt-3 border-l-2 border-primary/40 pl-3 text-sm leading-relaxed">{draft.highlightedText}</blockquote>}</section>}

    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label={editing ? "Edit annotation details" : `Create ${draft.kind} details`}>
    <label className="block space-y-1"><span className="text-sm font-medium">Title <span className="text-muted-foreground">(optional)</span></span><Input value={draft.title} maxLength={120} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder={isHighlight ? "Highlight label" : "Note title"} aria-invalid={Boolean(fieldErrors.title) || undefined} aria-describedby={fieldErrors.title ? "annotation-title-error" : undefined} />{fieldErrors.title && <span id="annotation-title-error" role="alert" className="block text-sm text-destructive">{fieldErrors.title}</span>}</label>

    {!editing && isHighlight && <label className="block space-y-1"><span className="text-sm font-medium">Highlighted text</span><Textarea value={draft.highlightedText} maxLength={5000} onChange={(event) => setDraft((current) => ({ ...current, highlightedText: event.target.value }))} className="min-h-24" placeholder="Paste the exact text selected from the source" aria-invalid={Boolean(fieldErrors.highlightedText) || undefined} aria-describedby={fieldErrors.highlightedText ? "annotation-highlight-error" : undefined} /><span className="text-xs leading-relaxed text-muted-foreground">Keep the excerpt exact. The source itself is not modified.</span>{fieldErrors.highlightedText && <span id="annotation-highlight-error" role="alert" className="block text-sm text-destructive">{fieldErrors.highlightedText}</span>}</label>}
    {editing && isHighlight && <p className="text-xs leading-relaxed text-muted-foreground">The highlighted excerpt and its source locator are preserved when editing this annotation.</p>}

    {!editing && <fieldset className="space-y-2 rounded-md border border-border p-3 sm:p-4"><legend className="px-1 text-sm font-medium">Source reference <span className="text-muted-foreground">(if provided)</span></legend><div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs font-medium"><span>Page number</span><Input type="number" min={1} step={1} value={draft.sourceReference?.pageNumber ?? ""} onChange={(event) => setDraft((current) => ({ ...current, sourceReference: { pageNumber: event.target.value ? Number(event.target.value) : null, pageReference: current.sourceReference?.pageReference ?? null, locator: current.sourceReference?.locator ?? null } }))} aria-invalid={Boolean(fieldErrors.reference) || undefined} aria-describedby={fieldErrors.reference ? "annotation-reference-error" : undefined} placeholder="For documents" /></label><label className="space-y-1 text-xs font-medium"><span>Page / section reference</span><Input maxLength={160} value={draft.sourceReference?.pageReference ?? ""} onChange={(event) => setDraft((current) => ({ ...current, sourceReference: { pageNumber: current.sourceReference?.pageNumber ?? null, pageReference: event.target.value, locator: current.sourceReference?.locator ?? null } }))} aria-invalid={Boolean(fieldErrors.reference) || undefined} aria-describedby={fieldErrors.reference ? "annotation-reference-error" : undefined} placeholder="For example, page or section" /></label></div><label className="block space-y-1 text-xs font-medium"><span>Source locator</span><Input maxLength={256} value={draft.sourceReference?.locator ?? ""} onChange={(event) => setDraft((current) => ({ ...current, sourceReference: { pageNumber: current.sourceReference?.pageNumber ?? null, pageReference: current.sourceReference?.pageReference ?? null, locator: event.target.value } }))} aria-invalid={Boolean(fieldErrors.reference) || undefined} aria-describedby={fieldErrors.reference ? "annotation-reference-error" : undefined} placeholder="A source-provided section or paragraph locator" /></label>{fieldErrors.reference && <p id="annotation-reference-error" role="alert" className="text-sm text-destructive">{fieldErrors.reference}</p>}</fieldset>}

    <label className="block space-y-1"><span className="text-sm font-medium">{isHighlight ? "Personal note" : "Note"}{isHighlight && <span className="text-muted-foreground"> (optional)</span>}</span><Textarea value={draft.body} maxLength={10000} onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} className="min-h-32" placeholder={isHighlight ? "Add your own context to this highlight" : "Write a personal note"} aria-invalid={Boolean(fieldErrors.body) || undefined} aria-describedby={fieldErrors.body ? "annotation-body-error" : undefined} />{fieldErrors.body && <span id="annotation-body-error" role="alert" className="block text-sm text-destructive">{fieldErrors.body}</span>}</label>

    {canAssociate && collections.length > 0 && <label className="block max-w-sm space-y-1"><span className="text-sm font-medium">Collection</span><select value={draft.collectionId} onChange={(event) => setDraft((current) => ({ ...current, collectionId: event.target.value }))} aria-invalid={Boolean(fieldErrors.collection) || undefined} aria-describedby={fieldErrors.collection ? "annotation-collection-error" : undefined} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">No collection</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>{fieldErrors.collection && <span id="annotation-collection-error" role="alert" className="block text-sm text-destructive">{fieldErrors.collection}</span>}</label>}

    <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}{busy ? "Saving..." : editing ? "Save changes" : `Save ${draft.kind}`}</Button></div>
    </form>
  </div>;
}

export function NotesHighlights({ initialResource, initialReference }: NotesHighlightsProps) {
  const router = useRouter();
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const collectionId = (searchParams.get("collection") ?? "all").slice(0, 120);
  const kind = searchParams.get("kind");
  const urlResourceType = searchParams.get("resourceType");
  const sort = searchParams.get("sort");
  const urlFilters: Filters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    kind: kind === "note" || kind === "highlight" ? kind : "all",
    resourceType: urlResourceType === "article" || urlResourceType === "research" || urlResourceType === "document" || urlResourceType === "topic" ? urlResourceType : "all",
    collectionId,
    sort: sort === "oldest" ? "oldest" : "recent",
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [items, setItems] = useState<Annotation[]>([]);
  const [collections, setCollections] = useState<AnnotationCollection[]>([]);
  const [capabilities, setCapabilities] = useState<{ createNote: boolean; createHighlight: boolean; associateCollection: boolean } | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [status, setStatus] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [originalDraft, setOriginalDraft] = useState<Draft | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [discardOpen, setDiscardOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [resourceQuery, setResourceQuery] = useState(initialResource?.id ?? "");
  const [resourceType, setResourceType] = useState<AnnotationResourceType>(initialResource?.type ?? "article");
  const [resources, setResources] = useState<AnnotationResource[]>([]);
  const [resourceStatus, setResourceStatus] = useState<LoadState | "idle">("idle");
  const [resourceError, setResourceError] = useState("");
  const resourceController = useRef<AbortController | null>(null);
  const isDirtyRef = useRef(false);
  const draftHistoryEntryRef = useRef(false);
  const pendingHistoryBackRef = useRef(false);
  const pendingNavigationRef = useRef<string | null>(null);
  const restoringHistoryRef = useRef(false);
  const allowHistoryPopRef = useRef(false);

  useEffect(() => {
    if (ready) setFilters(JSON.parse(urlFilterKey) as Filters);
  }, [ready, urlFilterKey]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as Filters;
    const controller = new AbortController();
    setItems([]);
    setCollections([]);
    setCapabilities(null);
    setStatus("loading");
    setError("");
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const response = await fetch(annotationListUrl(activeFilters, cursor), { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(errorCode(response.status));
      const result = parseAnnotationLibrary(await response.json());
      if (!result) throw new Error("response");
      return result;
    }, (current, incoming) => ({ ...incoming, items: [...current.items, ...incoming.items], collections: current.collections }))
      .then(({ result, loadedPages }) => {
        if (controller.signal.aborted) return;
        setItems(result.items);
        setCollections(result.collections);
        setCapabilities(result.capabilities);
        setNextCursor(result.nextCursor);
        setStatus("ready");
        setLoadingMore(false);
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(serviceError(cause));
        setStatus("error");
        setLoadingMore(false);
      });
    return () => {
      controller.abort();
      resourceController.current?.abort();
    };
  }, [ready, urlFilterKey, search, urlPage.page, refreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  const isDirty = Boolean(draft && originalDraft && JSON.stringify(draft) !== JSON.stringify(originalDraft));
  isDirtyRef.current = isDirty;
  useEffect(() => {
    function protectUnsavedDraft() {
      if (allowHistoryPopRef.current) {
        allowHistoryPopRef.current = false;
        const pendingNavigation = pendingNavigationRef.current;
        pendingNavigationRef.current = null;
        if (pendingNavigation) router.push(pendingNavigation);
        return;
      }
      if (restoringHistoryRef.current) {
        restoringHistoryRef.current = false;
        return;
      }
      if (!draftHistoryEntryRef.current) return;
      if (!isDirtyRef.current) {
        draftHistoryEntryRef.current = false;
        setDraft(null);
        setOriginalDraft(null);
        allowHistoryPopRef.current = true;
        window.history.back();
        return;
      }
      pendingHistoryBackRef.current = true;
      setDiscardOpen(true);
      restoringHistoryRef.current = true;
      window.history.forward();
    }
    window.addEventListener("popstate", protectUnsavedDraft);
    return () => window.removeEventListener("popstate", protectUnsavedDraft);
  }, [router]);

  useEffect(() => {
    if (!draft || !isDirty) return;
    function protectInternalNavigation(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self") || link.relList.contains("external")) return;
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin || (destination.pathname === window.location.pathname && destination.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      pendingNavigationRef.current = `${destination.pathname}${destination.search}${destination.hash}`;
      setDiscardOpen(true);
    }
    document.addEventListener("click", protectInternalNavigation, true);
    return () => document.removeEventListener("click", protectInternalNavigation, true);
  }, [draft, isDirty]);

  function addDraftHistoryEntry() {
    if (draftHistoryEntryRef.current) return;
    const state = window.history.state;
    const currentState = state && typeof state === "object" ? state as Record<string, unknown> : {};
    window.history.pushState({ ...currentState, brintellioDraftGuard: true }, "", window.location.href);
    draftHistoryEntryRef.current = true;
  }

  function closeDraft(continueBack = false) {
    resourceController.current?.abort();
    setDiscardOpen(false);
    setDraft(null);
    setOriginalDraft(null);
    if (!draftHistoryEntryRef.current) return;
    draftHistoryEntryRef.current = false;
    pendingHistoryBackRef.current = false;
    allowHistoryPopRef.current = true;
    window.history.go(continueBack ? -2 : -1);
  }

  useEffect(() => {
    if (!draft || !isDirty) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [draft, isDirty]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(search);
    for (const key of ["q", "kind", "resourceType", "collection", "sort"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.kind !== "all") params.set("kind", filters.kind);
    if (filters.resourceType !== "all") params.set("resourceType", filters.resourceType);
    if (filters.collectionId !== "all") params.set("collection", filters.collectionId);
    if (filters.sort !== "recent") params.set("sort", filters.sort);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function openCreate(kind: AnnotationKind) {
    if (!capabilities || (kind === "note" ? !capabilities.createNote : !capabilities.createHighlight)) return;
    addDraftHistoryEntry();
    const nextDraft = { id: null, kind, title: "", body: "", highlightedText: "", resource: null, sourceReference: initialReference ?? null, collectionId: "" } satisfies Draft;
    setDraft(nextDraft);
    setOriginalDraft(nextDraft);
    setResourceQuery(initialResource?.id ?? "");
    setResourceType(initialResource?.type ?? "article");
    setResources([]);
    setResourceStatus("idle");
    setResourceError("");
    setFormError("");
    setFieldErrors({});
  }

  function openEdit(item: Annotation) {
    if (!item.actions.edit) return;
    addDraftHistoryEntry();
    const nextDraft = { id: item.id, kind: item.kind, title: item.title ?? "", body: item.body, highlightedText: item.highlightedText ?? "", resource: item.resource, sourceReference: item.sourceReference, collectionId: item.collectionId ?? "" } satisfies Draft;
    setDraft(nextDraft);
    setOriginalDraft(nextDraft);
    setFormError("");
    setFieldErrors({});
  }

  function requestClose() {
    if (formBusy) return;
    if (isDirty) setDiscardOpen(true);
    else closeDraft();
  }

  function findResources(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resourceController.current?.abort();
    const controller = new AbortController();
    resourceController.current = controller;
    setResourceStatus("loading");
    setResourceError("");
    setResources([]);
    const url = annotationResourceSearchUrl(resourceQuery, resourceType, initialResource?.type === resourceType ? initialResource.id : undefined);
    void fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(errorCode(response.status));
        const result = parseCreateResourceResponse(await response.json());
        if (!result) throw new Error("response");
        if (controller.signal.aborted) return;
        setResources(result.resources);
        if (initialResource && initialResource.type === resourceType) {
          const selected = result.resources.find((resource) => resource.id === initialResource.id);
          if (selected) setDraft((current) => current && !current.id && !current.resource ? { ...current, resource: selected } : current);
        }
        setResourceStatus("ready");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setResourceError(serviceError(cause));
        setResourceStatus("error");
      });
  }

  function validateDraft(value: Draft) {
    const errors: Record<string, string> = {};
    if (!value.resource && !value.id) errors.resource = "Choose an accessible resource.";
    if (value.title.trim().length > 120) errors.title = "Titles must be 120 characters or fewer.";
    if (value.kind === "note" && !value.body.trim()) errors.body = "Write a note before saving.";
    if (value.kind === "highlight" && !value.id && !value.highlightedText.trim()) errors.highlightedText = "Add the exact text to highlight.";
    if (value.kind === "highlight" && !value.id && value.highlightedText.length > 5000) errors.highlightedText = "Highlighted text must be 5,000 characters or fewer.";
    if (value.body.length > 10000) errors.body = "Notes must be 10,000 characters or fewer.";
    if (value.kind === "highlight" && !value.id && !(value.sourceReference?.pageNumber || value.sourceReference?.pageReference?.trim() || value.sourceReference?.locator?.trim())) errors.reference = "Add a page, section reference, or source locator for this highlight.";
    if (value.sourceReference?.pageNumber !== null && value.sourceReference?.pageNumber !== undefined && (!Number.isSafeInteger(value.sourceReference.pageNumber) || value.sourceReference.pageNumber < 1)) errors.reference = "Page numbers must be positive whole numbers.";
    if (value.collectionId && !collections.some((collection) => collection.id === value.collectionId)) errors.collection = "Choose a collection returned by your account.";
    if (value.id && originalDraft && value.collectionId !== originalDraft.collectionId) {
      const current = items.find((item) => item.id === value.id);
      if (!capabilities?.associateCollection || !current?.actions.move) errors.collection = "Moving this annotation is not currently permitted.";
    }
    return errors;
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || formBusy) return;
    const errors = validateDraft(draft);
    setFieldErrors(errors);
    setFormError("");
    if (Object.keys(errors).length) return;
    setFormBusy(true);
    try {
      const isEditing = Boolean(draft.id);
      const collectionChanged = isEditing && draft.collectionId !== (originalDraft?.collectionId ?? "");
      const sourceReference = draft.sourceReference && (draft.sourceReference.pageNumber || draft.sourceReference.pageReference?.trim() || draft.sourceReference.locator?.trim())
        ? { pageNumber: draft.sourceReference.pageNumber, pageReference: draft.sourceReference.pageReference?.trim() || null, locator: draft.sourceReference.locator?.trim() || null }
        : null;
      const payload = isEditing
        ? { title: draft.title.trim() || null, body: draft.body, ...(collectionChanged ? { collectionId: draft.collectionId || null } : {}) }
        : {
          kind: draft.kind,
          title: draft.title.trim() || null,
          body: draft.body,
          ...(draft.kind === "highlight" ? { highlightedText: draft.highlightedText } : {}),
          resource: { type: draft.resource?.type, id: draft.resource?.id },
          sourceReference,
          collectionId: draft.collectionId || null,
        };
      const response = await fetch(isEditing ? `/api/v1/annotations/${encodeURIComponent(draft.id as string)}` : "/api/v1/annotations", {
        method: isEditing ? "PATCH" : "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(errorCode(response.status));
      const expectedStatus = isEditing ? 200 : 201;
      if (response.status !== expectedStatus) throw new Error("response");
      const saved = parseAnnotationMutation(await response.json());
      if (!saved || saved.kind !== draft.kind) throw new Error("response");
      if (saved.body !== draft.body || saved.title !== (draft.title.trim() || null)) throw new Error("response");
      if (isEditing && (saved.id !== draft.id || !draft.resource || saved.resource.id !== draft.resource.id || saved.resource.type !== draft.resource.type || saved.highlightedText !== draft.highlightedText || !referencesEqual(saved.sourceReference, draft.sourceReference) || (collectionChanged && saved.collectionId !== (draft.collectionId || null)))) throw new Error("response");
      if (!isEditing && (!draft.resource || saved.resource.id !== draft.resource.id || saved.resource.type !== draft.resource.type || saved.highlightedText !== (draft.kind === "highlight" ? draft.highlightedText : null) || !preservesSubmittedReference(sourceReference, saved.sourceReference) || saved.collectionId !== (draft.collectionId || null))) throw new Error("response");
      setDraft(null);
      setOriginalDraft(null);
      closeDraft();
      setFieldErrors({});
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setFormError(serviceError(cause, true));
    } finally {
      setFormBusy(false);
    }
  }

  async function deleteAnnotation(item: Annotation) {
    if (!item.actions.delete || mutatingId) return;
    setMutatingId(item.id);
    setActionError("");
    try {
      const response = await fetch(`/api/v1/annotations/${encodeURIComponent(item.id)}`, { method: "DELETE", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(errorCode(response.status));
      if (response.status !== 204) throw new Error("response");
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setActionError(serviceError(cause, true));
    } finally {
      setMutatingId(null);
    }
  }

  async function moveAnnotation(item: Annotation, collectionId: string) {
    if (!item.actions.move || !capabilities?.associateCollection || mutatingId) return;
    setMutatingId(item.id);
    setActionError("");
    try {
      const response = await fetch(`/api/v1/annotations/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ collectionId: collectionId || null }),
      });
      if (!response.ok) throw new Error(errorCode(response.status));
      if (response.status !== 200) throw new Error("response");
      const updated = parseAnnotationMutation(await response.json());
      if (!updated || updated.id !== item.id || updated.resource.id !== item.resource.id || updated.resource.type !== item.resource.type || updated.kind !== item.kind || updated.title !== item.title || updated.body !== item.body || updated.highlightedText !== item.highlightedText || !referencesEqual(updated.sourceReference, item.sourceReference) || updated.collectionId !== (collectionId || null)) throw new Error("response");
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setActionError(serviceError(cause, true));
    } finally {
      setMutatingId(null);
    }
  }

  function loadMore() {
    if (!nextCursor || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  const availableKinds: AnnotationKind[] = ["note", "highlight"].filter((kind): kind is AnnotationKind => kind === "note" ? Boolean(capabilities?.createNote) : Boolean(capabilities?.createHighlight));

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Knowledge · Personal workspace" title="Notes & Highlights" description="Create notes and highlights on accessible articles, research reports, documents, and topics." actions={<div className="flex flex-wrap gap-2">{availableKinds.map((kind) => <Button key={kind} type="button" variant={kind === "note" ? "default" : "outline"} onClick={() => openCreate(kind)}><Plus aria-hidden="true" />New {kind}</Button>)}<Button type="button" variant="outline" onClick={() => setRefreshKey((value) => value + 1)} disabled={status === "loading"}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />}Refresh</Button></div>} />
    <div className="mt-5 border-l-2 border-primary/40 pl-4 text-sm leading-relaxed text-muted-foreground"><p>Source links open the article or document, not a specific passage. References are shown as returned by the service.</p><p className="mt-1">Authorship is shown only when provided by the service. This page does not store notes in the browser or claim synchronization.</p></div>

    <form onSubmit={applyFilters} className="mt-5 grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_9rem_9rem_12rem_10rem_auto] xl:items-end" aria-label="Notes and highlights filters">
      <label className="space-y-1"><span className="text-xs font-medium">Search notes and highlights</span><span className="relative block"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" value={filters.query} maxLength={200} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Search your annotations" className="pl-9" /></span></label>
      <label className="space-y-1"><span className="text-xs font-medium">Kind</span><select value={filters.kind} onChange={(event) => setFilters((current) => ({ ...current, kind: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All</option><option value="note">Notes</option><option value="highlight">Highlights</option></select></label>
      <label className="space-y-1"><span className="text-xs font-medium">Source type</span><select value={filters.resourceType} onChange={(event) => setFilters((current) => ({ ...current, resourceType: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All sources</option><option value="article">Articles</option><option value="research">Research reports</option><option value="document">Documents</option><option value="topic">Topics</option></select></label>
      <label className="space-y-1"><span className="text-xs font-medium">Collection</span><select value={filters.collectionId} onChange={(event) => setFilters((current) => ({ ...current, collectionId: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All collections</option><option value="none">No collection</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select></label>
      <label className="space-y-1"><span className="text-xs font-medium">Sort by</span><select value={filters.sort} onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="recent">Recently updated</option><option value="oldest">Oldest updated</option></select></label>
      <Button type="submit" variant="outline" disabled={status === "loading"}><Search aria-hidden="true" />Apply</Button>
    </form>

    {actionError && <p role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{actionError}</p>}
    {status === "loading" && <p role="status" className="mt-4 rounded-lg border border-border px-4 py-10 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading personal notes and highlights...</p>}
    {status === "error" && <div role="alert" className="mt-4 rounded-lg border border-border px-4 py-8 text-center"><p className="text-sm">{error}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/annotations</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}>Retry annotations</Button></div>}
    {status === "ready" && items.length === 0 && <div className="mt-4 rounded-lg border border-border bg-card"><EmptyState icon={BookMarked} title="No notes or highlights found" description={urlFilters.query || urlFilters.kind !== "all" || urlFilters.resourceType !== "all" || urlFilters.collectionId !== "all" ? "No saved annotations match the selected filters. Try broadening your search." : "Notes and saved excerpts will appear here after the annotation service confirms they are saved."} action={availableKinds.length > 0 ? <div className="flex flex-wrap justify-center gap-2">{availableKinds.map((kind) => <Button key={kind} type="button" variant="outline" onClick={() => openCreate(kind)}>Create {kind}</Button>)}</div> : undefined} /></div>}
    {status === "ready" && items.length > 0 && <ul className="mt-4 space-y-3">{items.map((item) => {
      const busy = mutatingId === item.id;
      const href = sourceHref(item.resource);
      return <li key={item.id}><article className="rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{item.kind}</span><span className="text-xs capitalize text-muted-foreground">{item.resource.type}</span>{item.collectionName && <span className="text-xs text-muted-foreground">· {item.collectionName}</span>}</div>{item.title && <h2 className="mt-3 break-words font-editorial text-xl tracking-tight">{item.title}</h2>}
          <p className="mt-2 text-sm"><span className="text-muted-foreground">Source: </span><Link href={href} className="break-words font-medium underline decoration-border underline-offset-4">{item.resource.title}</Link></p>
          {item.kind === "highlight" && item.highlightedText && <div className="mt-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Saved excerpt</p><blockquote className="mt-2 whitespace-pre-wrap break-words border-l-2 border-primary/40 pl-3 text-sm leading-relaxed">{item.highlightedText}</blockquote></div>}
          {item.body && <div className="mt-4"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.origin === "user" ? "User-written note" : item.origin === "ai" ? "AI-generated annotation" : "Annotation · authorship not provided"}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{item.body}</p></div>}
          <p className="mt-3 text-xs text-muted-foreground">Source reference: {referenceLabel(item.sourceReference)}</p><p className="mt-1 text-xs text-muted-foreground">Updated {formatDiscoverDate(item.updatedAt)}</p>
        </div><div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {item.actions.move && capabilities?.associateCollection && <label className="sr-only" htmlFor={`annotation-collection-${item.id}`}>Associate {item.kind} with a collection</label>}
          {item.actions.move && capabilities?.associateCollection && <select id={`annotation-collection-${item.id}`} aria-label={`Move ${item.kind} to a collection`} value={item.collectionId ?? ""} disabled={busy} onChange={(event) => void moveAnnotation(item, event.target.value)} className="h-9 max-w-48 rounded-md border border-input bg-background px-2 text-xs"><option value="">No collection</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}
          {item.actions.edit && <Button type="button" variant="outline" size="sm" onClick={() => openEdit(item)}><Pencil aria-hidden="true" />Edit</Button>}
          {item.actions.delete && <ConfirmationDialog trigger={<Button type="button" variant="outline" size="sm" aria-label={`Delete ${item.kind}: ${item.title ?? item.resource.title}`}><Trash2 aria-hidden="true" />Delete</Button>} title={`Delete ${item.kind}?`} description="This permanently removes the personal annotation after the service confirms the deletion. The source article or document will not be deleted." confirmLabel="Delete annotation" variant="destructive" onConfirm={() => void deleteAnnotation(item)} />}
        </div></div>
      </article></li>;
    })}</ul>}
      {status === "ready" && nextCursor && urlPage.page < MAX_URL_PAGE && <div className="mt-4 text-center"><Button type="button" variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading..." : "Load more annotations"}</Button></div>}

    <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open) requestClose(); }}>
      {draft && <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{draft.id ? `Edit ${draft.kind}` : `Create ${draft.kind}`}</DialogTitle><DialogDescription>{draft.id ? "Edit your personal annotation. Its source and page reference are preserved." : "Choose an accessible source. The server confirms persistence and source authorization before the annotation appears in your list."}</DialogDescription></DialogHeader>
         <div className="max-h-[65dvh] overflow-y-auto pr-1"><DraftEditor draft={draft} setDraft={(updater) => { setDraft((current) => current ? updater(current) : current); setFieldErrors({}); }} editing={Boolean(draft.id)} collections={collections} canAssociate={Boolean(capabilities?.associateCollection && (!draft.id || items.find((item) => item.id === draft.id)?.actions.move))} initialResource={initialResource} onFindResources={findResources} resources={resources} resourceQuery={resourceQuery} setResourceQuery={setResourceQuery} resourceType={resourceType} setResourceType={setResourceType} resourceStatus={resourceStatus} resourceError={resourceError} fieldErrors={fieldErrors} busy={formBusy} onSubmit={saveDraft} onCancel={requestClose} /></div>
        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      </DialogContent>}
    </Dialog>
    <Dialog open={discardOpen} onOpenChange={(open) => { setDiscardOpen(open); if (!open) { pendingHistoryBackRef.current = false; pendingNavigationRef.current = null; } }}><DialogContent><DialogHeader><DialogTitle>Discard unsaved changes?</DialogTitle><DialogDescription>Your edits have not been confirmed by the annotation service. Discarding will lose this draft.</DialogDescription></DialogHeader><DialogFooter><Button type="button" variant="outline" onClick={() => { setDiscardOpen(false); pendingHistoryBackRef.current = false; pendingNavigationRef.current = null; }}>Keep editing</Button><Button type="button" variant="destructive" onClick={() => closeDraft(pendingHistoryBackRef.current)}>Discard changes</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}
