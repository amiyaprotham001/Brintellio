"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookMarked, Bookmark, FolderPlus, LoaderCircle, Pencil, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverDate, isRecord } from "@/lib/discover/contracts";
import { isLibraryRouteId, libraryItemsUrl, parseLibraryCollection, parseLibraryCollectionDetail, parseLibrarySavedItem, parsePersonalLibrary, type LibraryCollection, type LibrarySavedItem } from "@/lib/library/contracts";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";

type PersonalLibraryProps = { collectionId?: string };
type Filters = { query: string; resourceType: string; sort: string };
type LoadState = "loading" | "ready" | "error";
const emptyFilters: Filters = { query: "", resourceType: "all", sort: "recent" };
const resourceTypeLabels = { article: "Article", research: "Research", document: "Document", topic: "Topic" } as const;

function errorCode(status: number) {
  if (status === 401) return "session";
  if (status === 403) return "permission";
  if (status === 404) return "unavailable";
  if (status === 422) return "resource-unavailable";
  return "request";
}

function libraryError(error: unknown, detail: boolean) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "session") return "Your session could not be verified. Sign in again to view your private library.";
  if (reason === "permission") return detail ? "This collection could not be found or you do not have permission to view it." : "You do not have permission to view this library.";
  if (reason === "unavailable") return detail ? "This collection could not be found or you do not have permission to view it." : "Your personal library is not connected yet.";
  if (reason === "resource-unavailable") return "That resource type is unavailable. The library currently supports processed private documents only.";
  if (reason === "response") return "The library service returned an unreadable response. No saved resources are shown.";
  return "Your personal library could not be loaded. Try again.";
}

function collectionUrl(collectionId: string, filters: Filters, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.resourceType !== "all") params.set("type", filters.resourceType);
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/library/collections/${encodeURIComponent(collectionId)}?${params.toString()}`;
}

function resourceHref(item: LibrarySavedItem) {
  const id = encodeURIComponent(item.resourceId);
  if (item.resourceType === "article") return `/app/articles/${id}`;
  if (item.resourceType === "document") return `/app/documents/${id}`;
  if (item.resourceType === "topic") return `/app/topics/${id}`;
  if (item.resourceType === "research" && isNavigableResearchTaskId(item.resourceId)) return `/app/research?taskId=${id}`;
  return null;
}

function responseCollection(value: unknown) {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  return parseLibraryCollection(value.data);
}

function CollectionCard({ collection, active, onRename }: { collection: LibraryCollection; active: boolean; onRename: (collection: LibraryCollection) => void }) {
  return <li className={`rounded-md border p-3 ${active ? "border-primary/40 bg-primary/5" : "border-border bg-card"}`}>
       <div className="flex min-w-0 items-start justify-between gap-2">
      <Link href={`/app/library/collections/${encodeURIComponent(collection.id)}`} aria-current={active ? "page" : undefined} className="min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="block truncate text-sm font-medium">{collection.name}</span>
        <span className="mt-1 block text-xs text-muted-foreground">{collection.itemCount} {collection.itemCount === 1 ? "saved item" : "saved items"}</span>
      </Link>
       {collection.actions.rename && <Button type="button" variant="ghost" size="icon" aria-label={`Rename ${collection.name}`} onClick={() => onRename(collection)}><Pencil aria-hidden="true" /></Button>}
    </div>
  </li>;
}

export function PersonalLibrary({ collectionId }: PersonalLibraryProps) {
  const router = useRouter();
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const resourceType = searchParams.get("type");
  const sort = searchParams.get("sort");
  const urlFilters: Filters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    resourceType: resourceType && ["article", "research", "document", "topic"].includes(resourceType) ? resourceType : "all",
    sort: sort && ["recent", "oldest", "title"].includes(sort) ? sort : "recent",
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [items, setItems] = useState<LibrarySavedItem[]>([]);
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const [activeCollection, setActiveCollection] = useState<LibraryCollection | null>(null);
  const [canCreateCollection, setCanCreateCollection] = useState(false);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [status, setStatus] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [collectionName, setCollectionName] = useState("");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [createError, setCreateError] = useState("");
  const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [collectionBusy, setCollectionBusy] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [mutationUncertain, setMutationUncertain] = useState(false);
  const itemActionInFlight = useRef(false);
  const collectionActionInFlight = useRef(false);
  const loadedFilterKey = useRef<string | null>(null);
  useEffect(() => {
    if (ready) setFilters(JSON.parse(urlFilterKey) as Filters);
  }, [ready, urlFilterKey]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as Filters;
    const controller = new AbortController();
    const loadKey = `${collectionId ?? ""}:${urlFilterKey}`;
    const continuing = urlPage.page > 1 && loadedFilterKey.current === loadKey;
    if (!continuing) {
      loadedFilterKey.current = null;
      setItems([]);
      setCollections([]);
      setActiveCollection(null);
      setCanCreateCollection(false);
      setNextCursor(null);
      setLoadingMore(false);
      setMoreError("");
      setStatus("loading");
      setError("");
    } else {
      setLoadingMore(true);
    }
    if (collectionId && !isLibraryRouteId(collectionId)) {
      setError(libraryError(new Error("unavailable"), true));
      setStatus("error");
      setLoadingMore(false);
      return () => controller.abort();
    }
    void fetchCursorPages(urlPage.page, async (cursor) => {
      const url = collectionId ? collectionUrl(collectionId, activeFilters, cursor) : libraryItemsUrl(activeFilters, cursor);
      const response = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(errorCode(response.status));
      const payload: unknown = await response.json();
      const data = collectionId ? parseLibraryCollectionDetail(payload, collectionId) : parsePersonalLibrary(payload);
      if (!data) throw new Error("response");
      return {
        items: data.items,
        collections: data.collections,
        canCreateCollection: data.capabilities.createCollection,
        activeCollection: collectionId ? (data as NonNullable<ReturnType<typeof parseLibraryCollectionDetail>>).collection : null,
        nextCursor: data.nextCursor,
      };
    }, (current, incoming) => ({ ...incoming, items: [...current.items, ...incoming.items], collections: current.collections }))
      .then(({ result, loadedPages }) => {
        if (controller.signal.aborted) return;
        loadedFilterKey.current = loadKey;
        setItems(result.items);
        setCollections(result.collections);
        setCanCreateCollection(result.canCreateCollection);
        setNextCursor(result.nextCursor);
        setActiveCollection(result.activeCollection);
        setStatus("ready");
        setLoadingMore(false);
        setMoreError("");
        setMutationUncertain(false);
        setActionError("");
        setCreateError("");
        setCollectionError("");
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (continuing) {
          setMoreError(`The next page could not be loaded. ${libraryError(cause, Boolean(collectionId))}`);
          setStatus("ready");
        } else {
          setError(libraryError(cause, Boolean(collectionId)));
          setStatus("error");
        }
        setLoadingMore(false);
      });
    return () => controller.abort();
  }, [ready, urlFilterKey, search, urlPage.page, collectionId, refreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(search);
    for (const key of ["q", "type", "sort"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.resourceType !== "all") params.set("type", filters.resourceType);
    if (filters.sort !== "recent") params.set("sort", filters.sort);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadMore() {
    if (moreError && urlPage.page > 1) {
      setLoadingMore(true);
      setMoreError("");
      setRefreshKey((value) => value + 1);
      return;
    }
    if (!nextCursor || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    setMoreError("");
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  async function createCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = collectionName.trim();
    if (!name || name.length > 80 || !canCreateCollection || status !== "ready" || loadingMore || mutationUncertain || collectionActionInFlight.current) return;
    collectionActionInFlight.current = true;
    setCreatingCollection(true);
    setCreateError("");
    try {
      const response = await fetch("/api/v1/library/collections", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) throw new Error(errorCode(response.status));
      if (response.status !== 201) throw new Error("response");
      const collection = responseCollection(await response.json());
      if (!collection) throw new Error("response");
      setCollections((current) => [collection, ...current]);
      setCollectionName("");
      if (collectionId) router.push(`/app/library/collections/${encodeURIComponent(collection.id)}`);
    } catch (cause) {
      setCreateError(`${libraryError(cause, false)} The change could not be confirmed. Refresh before trying again.`);
      setMutationUncertain(true);
    } finally {
      collectionActionInFlight.current = false;
      setCreatingCollection(false);
    }
  }

  function beginRename(collection: LibraryCollection) {
    setEditingCollectionId(collection.id);
    setEditingName(collection.name);
    setCollectionError("");
  }

  async function renameCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = editingName.trim();
    const original = collections.find((collection) => collection.id === editingCollectionId) ?? (activeCollection?.id === editingCollectionId ? activeCollection : null);
    if (!editingCollectionId || !name || name.length > 80 || !original?.actions.rename || status !== "ready" || loadingMore || mutationUncertain || collectionActionInFlight.current) return;
    collectionActionInFlight.current = true;
    setCollectionBusy(true);
    setCollectionError("");
    try {
      const response = await fetch(`/api/v1/library/collections/${encodeURIComponent(editingCollectionId)}`, {
        method: "PATCH",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) throw new Error(errorCode(response.status));
      const updated = responseCollection(await response.json());
      if (!updated || updated.id !== original.id) throw new Error("response");
      setCollections((current) => current.map((collection) => collection.id === updated.id ? updated : collection));
      setActiveCollection((current) => current?.id === updated.id ? updated : current);
      setEditingCollectionId(null);
    } catch (cause) {
      setCollectionError(`${libraryError(cause, true)} The change could not be confirmed. Refresh before trying again.`);
      setMutationUncertain(true);
    } finally {
      collectionActionInFlight.current = false;
      setCollectionBusy(false);
    }
  }

  async function mutateItem(item: LibrarySavedItem, operation: "move" | "remove", targetCollectionId?: string | null) {
    if (itemActionInFlight.current || status !== "ready" || loadingMore || mutationUncertain || (operation === "move" ? !item.actions.move : !item.actions.remove)) return;
    itemActionInFlight.current = true;
    setBusyItemId(item.id);
    setActionError("");
    try {
      const response = operation === "remove"
        ? await fetch(`/api/v1/library/saved-items/${encodeURIComponent(item.id)}`, { method: "DELETE", headers: { Accept: "application/json" } })
        : await fetch(`/api/v1/library/saved-items/${encodeURIComponent(item.id)}`, {
          method: "PATCH",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ collectionId: targetCollectionId ?? null }),
        });
      if (!response.ok) throw new Error(errorCode(response.status));
      if (operation === "remove") {
        if (response.status !== 204) throw new Error("response");
      } else {
        if (response.status !== 200) throw new Error("response");
        const updated = parseLibrarySavedItem(await response.json());
        if (!updated || updated.id !== item.id || updated.resourceId !== item.resourceId || updated.resourceType !== item.resourceType || updated.collectionId !== (targetCollectionId ?? null)) throw new Error("response");
      }
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setActionError(`${libraryError(cause, Boolean(collectionId))} The change could not be confirmed. Refresh before trying again.`);
      setMutationUncertain(true);
    } finally {
      itemActionInFlight.current = false;
      setBusyItemId(null);
    }
  }

  const currentName = activeCollection?.name ?? "Personal Library";
  const hasActiveFilters = Boolean(urlFilters.query || urlFilters.resourceType !== "all" || urlFilters.sort !== "recent");
  const hasSearchFilters = Boolean(urlFilters.query || urlFilters.resourceType !== "all");
  const actionsDisabled = status !== "ready" || loadingMore || mutationUncertain || Boolean(busyItemId) || creatingCollection || collectionBusy;

  function clearFilters() {
    setFilters(emptyFilters);
    const params = new URLSearchParams(search);
    for (const key of ["q", "type", "sort"]) params.delete(key);
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader
      eyebrow="Knowledge · Your space"
      title={currentName}
      description={collectionId ? "Explore the resources returned for this collection." : "Organize processed private documents. Articles, research, and topics become available when their source services are enabled."}
      actions={<Button type="button" variant="outline" onClick={() => setRefreshKey((value) => value + 1)} disabled={status === "loading" || loadingMore || Boolean(busyItemId) || creatingCollection || collectionBusy}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <RefreshCw aria-hidden="true" />}Refresh library</Button>}
    />

    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(14rem,0.72fr)_minmax(0,2fr)]">
      <aside className="space-y-5" aria-label="Library collections and actions">
        <Link href="/app/library" aria-current={!collectionId ? "page" : undefined} className={`flex items-center gap-2 rounded-md border px-3 py-2.5 text-sm font-medium ${!collectionId ? "border-primary/40 bg-primary/5 text-primary" : "border-border bg-card hover:bg-muted/40"}`}><Bookmark aria-hidden="true" className="size-4" />All saved items</Link>
        <Link href="/app/notes" className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2.5 text-sm font-medium hover:bg-muted/40"><BookMarked aria-hidden="true" className="size-4 text-primary" />Notes &amp; Highlights</Link>

        <section aria-labelledby="library-collections-heading" className="border-t border-border pt-4">
          <div className="flex items-center justify-between gap-2"><h2 id="library-collections-heading" className="font-editorial text-lg">Collections</h2>{status === "ready" && <span className="text-xs tabular-nums text-muted-foreground" aria-label={`${collections.length} collections returned`}>{collections.length}</span>}</div>
          {collections.length > 0 ? <ul className="mt-3 space-y-2">{collections.map((collection) => <CollectionCard key={collection.id} collection={collection} active={collection.id === collectionId} onRename={beginRename} />)}</ul> : status === "ready" ? <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Collections you create will appear here.</p> : null}
          {editingCollectionId && editingCollectionId !== collectionId && <form onSubmit={renameCollection} className="mt-3 space-y-2 rounded-md border border-border p-3" aria-label="Rename collection form"><label htmlFor="rename-collection" className="text-xs font-medium">Collection name</label><Input id="rename-collection" value={editingName} maxLength={80} onChange={(event) => setEditingName(event.target.value)} autoFocus /><div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={actionsDisabled || !editingName.trim()}>{collectionBusy ? "Renaming..." : "Save name"}</Button><Button type="button" variant="ghost" size="sm" onClick={() => setEditingCollectionId(null)} disabled={collectionBusy}>Cancel</Button></div>{collectionError && <p role="alert" className="text-xs text-destructive">{collectionError}</p>}</form>}
        </section>

         {canCreateCollection && status === "ready" && <form onSubmit={createCollection} className="space-y-2 border-t border-border pt-4" aria-label="Create collection form"><label htmlFor="new-collection-name" className="flex items-center gap-2 text-sm font-medium"><FolderPlus aria-hidden="true" className="size-4 text-primary" />Create collection</label><Input id="new-collection-name" value={collectionName} maxLength={80} onChange={(event) => setCollectionName(event.target.value)} placeholder="Collection name" /><Button type="submit" variant="outline" className="w-full" disabled={actionsDisabled || !collectionName.trim()}>{creatingCollection ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <FolderPlus aria-hidden="true" />}{creatingCollection ? "Creating..." : "Create collection"}</Button>{createError && <p role="alert" className="text-xs text-destructive">{createError}</p>}</form>}
      </aside>

      <section aria-labelledby="library-items-heading" className="min-w-0">
        {collectionId && <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Link href="/app/library" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft aria-hidden="true" className="size-4" />All saved items</Link>{activeCollection?.actions.rename && <Button type="button" variant="outline" size="sm" onClick={() => beginRename(activeCollection)}><Pencil aria-hidden="true" />Rename collection</Button>}</div>}
        {editingCollectionId === collectionId && collectionId && <form onSubmit={renameCollection} className="mb-4 grid gap-2 rounded-md border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end" aria-label="Rename current collection"><label htmlFor="rename-current-collection" className="space-y-1 text-xs font-medium"><span>Collection name</span><Input id="rename-current-collection" value={editingName} maxLength={80} onChange={(event) => setEditingName(event.target.value)} /></label><Button type="submit" size="sm" disabled={actionsDisabled || !editingName.trim()}>{collectionBusy ? "Renaming..." : "Save name"}</Button><Button type="button" variant="ghost" size="sm" disabled={collectionBusy} onClick={() => setEditingCollectionId(null)}>Cancel</Button>{collectionError && <p role="alert" className="text-sm text-destructive sm:col-span-3">{collectionError}</p>}</form>}

        <h2 id="library-items-heading" className="sr-only">{collectionId ? "Collection items" : "Saved items"}</h2>
        <form onSubmit={applyFilters} className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-[minmax(0,1fr)_10rem_12rem_auto] xl:items-end" aria-label="Library filters">
          <label className="space-y-1"><span className="text-xs font-medium">Search saved items</span><span className="relative block"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" value={filters.query} maxLength={200} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Search your library" className="pl-9" /></span></label>
          <label className="space-y-1"><span className="text-xs font-medium">Resource type</span><select value={filters.resourceType} onChange={(event) => setFilters((current) => ({ ...current, resourceType: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All types</option><option value="article">Articles</option><option value="research">Research</option><option value="document">Documents</option><option value="topic">Topics</option></select></label>
          <label className="space-y-1"><span className="text-xs font-medium">Sort by</span><select value={filters.sort} onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="recent">Recently saved</option><option value="oldest">Oldest saved</option><option value="title">Title</option></select></label>
          <div className="flex flex-wrap gap-2 xl:justify-end"><Button type="submit" variant="outline" disabled={status === "loading" || loadingMore || Boolean(busyItemId) || creatingCollection || collectionBusy}><Search aria-hidden="true" />Apply filters</Button>{hasActiveFilters && <Button type="button" variant="ghost" onClick={clearFilters} disabled={Boolean(busyItemId) || creatingCollection || collectionBusy}>Clear filters</Button>}</div>
        </form>

        {actionError && <p role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{actionError}</p>}
        {status === "loading" && <p role="status" className="mt-4 border-t border-border px-4 py-10 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 motion-safe:animate-spin" />Loading your library...</p>}
        {status === "error" && <div role="alert" className="mt-4 rounded-lg border border-border px-4 py-8 text-center"><p className="text-sm">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}>Retry library</Button></div>}
        {status === "ready" && items.length === 0 && <div className="mt-4 rounded-lg border border-border bg-card"><EmptyState icon={collectionId ? FolderPlus : Bookmark} title={hasSearchFilters ? "No saved items match these filters" : collectionId ? "This collection is empty" : "No saved items returned"} description={hasSearchFilters ? "Try another search term or resource type. No unrelated resources are substituted." : collectionId ? "Saved resources returned for this collection will appear here." : "Saved resources returned by the library will appear here. Saving depends on the relevant service."} /></div>}
        {status === "ready" && items.length > 0 && <><p className="mt-5 text-xs tabular-nums text-muted-foreground" role="status">Showing {items.length} saved {items.length === 1 ? "item" : "items"}{nextCursor ? " so far" : ""}.</p><ul className="mt-2 divide-y divide-border border-y border-border">{items.map((item) => {
          const href = resourceHref(item);
          return <li key={item.id} className="py-4 sm:py-5">
            <article className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1"><div className="mb-1 flex flex-wrap items-center gap-2"><span className="inline-flex rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{resourceTypeLabels[item.resourceType]}</span>{item.collectionName && <span className="text-xs text-muted-foreground">in {item.collectionName}</span>}</div><h3 className="break-words font-editorial text-lg leading-snug tracking-tight">{href ? <Link href={href} className="underline decoration-border underline-offset-4 hover:text-primary">{item.title}</Link> : item.title}</h3>{item.description && <p className="mt-1 max-w-reading break-words text-sm leading-relaxed text-muted-foreground">{item.description}</p>}{item.sourceName && <p className="mt-2 break-words text-xs text-muted-foreground">Source: {item.sourceName}</p>}{item.savedAt && <p className="mt-2 text-xs text-muted-foreground">Saved {formatDiscoverDate(item.savedAt)}</p>}{!href && <p className="mt-2 text-xs text-muted-foreground">Resource link unavailable</p>}{item.tags.length > 0 && <p className="mt-2 break-words text-xs text-muted-foreground">Tags: {item.tags.join(", ")}</p>}</div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {item.actions.move && <label className="sr-only" htmlFor={`move-${item.id}`}>Move {item.title} to a collection</label>}
                {item.actions.move && <select id={`move-${item.id}`} aria-label={`Move ${item.title} to a collection`} value={item.collectionId ?? ""} disabled={actionsDisabled} onChange={(event) => void mutateItem(item, "move", event.target.value || null)} className="h-9 max-w-full rounded-md border border-input bg-background px-2 text-xs sm:max-w-48 sm:text-sm"><option value="">No collection</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}
                {item.actions.remove && <ConfirmationDialog trigger={<Button type="button" variant="outline" size="sm" aria-label={`Remove ${item.title} from library`} disabled={actionsDisabled}>{busyItemId === item.id ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <Trash2 aria-hidden="true" />}Remove</Button>} title="Remove saved item?" description={`This requests removal of “${item.title}” from your library, not deletion of the original resource.`} confirmLabel="Remove saved item" variant="destructive" onConfirm={() => void mutateItem(item, "remove")} />}
              </div>
            </article>
          </li>;
        })}</ul></>}
        {moreError && <p role="alert" className="mt-3 text-sm text-destructive">{moreError}</p>}
        {status === "ready" && nextCursor && urlPage.page < MAX_URL_PAGE && <div className="mt-4 text-center"><Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more..." : moreError ? "Retry loading saved items" : "Load more saved items"}</Button></div>}
      </section>
    </div>
  </div>;
}
