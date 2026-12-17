"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { LoaderCircle, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";

const openGlobalSearchEvent = "brintellio:open-global-search";

interface SearchResult {
  id: string;
  type: "article" | "document" | "research" | "topic";
  title: string;
  snippet?: string;
}

type SearchStatus = "idle" | "loading" | "results" | "empty" | "error";
const searchGroups: { type: SearchResult["type"]; label: string }[] = [
  { type: "article", label: "Articles" },
  { type: "research", label: "Research" },
  { type: "document", label: "Documents" },
  { type: "topic", label: "Topics" },
];
interface SearchPage {
  results: SearchResult[];
  nextCursor: string | null;
}

export function GlobalSearchShortcutButton({
  label = "Search workspace",
  variant = "outline",
  compactOnMobile = false,
  showHint = true,
  className,
}: {
  label?: string;
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
  compactOnMobile?: boolean;
  showHint?: boolean;
  className?: string;
}) {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  return (
    <Button
      type="button"
      variant={variant}
      disabled={!hydrated}
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={() => window.dispatchEvent(new Event(openGlobalSearchEvent))}
      className={cn(
        compactOnMobile ? "!h-[44px]" : "h-control-lg",
        compactOnMobile && "!w-[44px] justify-center px-0 text-muted-foreground sm:!w-[176px] sm:justify-start sm:px-3 lg:!w-[260px]",
        className,
      )}
    >
      <Search aria-hidden="true" />
      <span className={cn(compactOnMobile && "sr-only sm:not-sr-only sm:whitespace-nowrap")}>{label}</span>
      {showHint && <kbd className="ml-auto hidden rounded border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground xl:inline">Ctrl+K / Cmd+K</kbd>}
    </Button>
  );
}

function isSearchResult(value: unknown): value is SearchResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  const supportedTypes = ["article", "document", "research", "topic"];
  const valid = (
    typeof result.id === "string" && result.id.trim().length > 0 &&
    typeof result.type === "string" && supportedTypes.includes(result.type) &&
    typeof result.title === "string" && result.title.trim().length > 0 &&
    (result.snippet === undefined || typeof result.snippet === "string")
  );
  if (!valid || typeof result.id !== "string") return false;
  if (result.type === "research" && !isNavigableResearchTaskId(result.id)) return false;
  if (result.type !== "research" && (result.id === "." || result.id === "..")) return false;
  try {
    encodeURIComponent(result.id);
    return true;
  } catch {
    return false;
  }
}

function getSearchResultHref(result: SearchResult) {
  const id = encodeURIComponent(result.id);
  switch (result.type) {
    case "article": return `/app/articles/${id}`;
    case "document": return `/app/documents/${id}`;
    case "research": return `/app/research?taskId=${id}`;
    case "topic": return `/app/topics/${id}`;
  }
}

function getSearchPage(payload: unknown): SearchPage | null {
  if (!payload || typeof payload !== "object") return null;
  const envelope = payload as { data?: unknown; page?: unknown };
  if (!Array.isArray(envelope.data) || !envelope.page || typeof envelope.page !== "object") return null;
  const nextCursor = (envelope.page as { nextCursor?: unknown }).nextCursor;
  if (nextCursor !== null && (typeof nextCursor !== "string" || !nextCursor)) return null;
  const results = envelope.data;
  return results.every(isSearchResult) ? { results, nextCursor } : null;
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const openRef = useRef(false);

  useEffect(() => {
    function rememberFocusAndOpen() {
      if (openRef.current) return;
      const activeElement = document.activeElement;
      returnFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;
      openRef.current = true;
      setOpen(true);
    }

    function handleShortcut(event: KeyboardEvent) {
      const target = event.target;
      const editing = target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest("input, textarea, select, [contenteditable='true']")));
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k" && !editing) {
        event.preventDefault();
        rememberFocusAndOpen();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    window.addEventListener(openGlobalSearchEvent, rememberFocusAndOpen);
    return () => {
      window.removeEventListener("keydown", handleShortcut);
      window.removeEventListener(openGlobalSearchEvent, rememberFocusAndOpen);
      controllerRef.current?.abort();
    };
  }, []);

  function handleOpenChange(nextOpen: boolean) {
    openRef.current = nextOpen;
    setOpen(nextOpen);
    if (!nextOpen) {
      controllerRef.current?.abort();
      controllerRef.current = null;
      setQuery("");
      setSubmittedQuery("");
      setResults([]);
      setNextCursor(null);
      setLoadingMore(false);
      setMoreError("");
      setStatus("idle");
      setErrorMessage("");
    }
  }

  async function search(term: string, cursor?: string) {
    const normalizedQuery = term.trim();
    if (!normalizedQuery || normalizedQuery.length > 200) return;

    inputRef.current?.focus();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    if (cursor) {
      setLoadingMore(true);
      setMoreError("");
    } else {
      setSubmittedQuery(normalizedQuery);
      setResults([]);
      setNextCursor(null);
      setLoadingMore(false);
      setMoreError("");
      setStatus("loading");
      setErrorMessage("");
    }

    try {
      const params = new URLSearchParams({ q: normalizedQuery });
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`/api/v1/search?${params.toString()}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 404) throw new Error("unavailable");
        if (response.status === 401) throw new Error("session");
        if (response.status === 403) throw new Error("permission");
        if (response.status === 429) throw new Error("rate-limit");
        throw new Error("request");
      }

      const payload: unknown = await response.json();
      if (controller.signal.aborted) return;
      const page = getSearchPage(payload);
      if (!page || (cursor && page.nextCursor === cursor)) throw new Error("response");
      setResults((current) => cursor ? [...current, ...page.results] : page.results);
      setNextCursor(page.nextCursor);
      setStatus(page.results.length || page.nextCursor || (cursor && results.length) ? "results" : "empty");
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof Error ? error.message : "request";
      const message =
        reason === "unavailable"
          ? cursor ? "Workspace search is unavailable. More results could not be loaded." : "Workspace search is unavailable. Try again when the service is available."
           : reason === "session"
             ? "Your session could not be verified. Sign in again before searching."
             : reason === "permission"
               ? "Your account is not permitted to search these workspace resources."
             : reason === "rate-limit"
              ? "Search is temporarily rate-limited. Try again shortly."
              : "Search could not be completed. Try again later.";
      if (cursor) setMoreError(message);
      else {
        setErrorMessage(message);
        setStatus("error");
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        if (cursor) setLoadingMore(false);
      }
    }
  }

  function loadMore() {
    if (!nextCursor || loadingMore || status !== "results") return;
    void search(submittedQuery, nextCursor);
  }

  function handleCloseAutoFocus(event: Event) {
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "loading") return;
    void search(query);
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    if (status === "error") {
      setStatus("idle");
      setErrorMessage("");
    }
    if (value.trim() !== submittedQuery) {
      controllerRef.current?.abort();
      controllerRef.current = null;
      if (status === "loading") setStatus("idle");
      setLoadingMore(false);
      setMoreError("");
    }
  }

  return (
    <>
      <GlobalSearchShortcutButton compactOnMobile className="truncate" />
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent showClose={false} onCloseAutoFocus={handleCloseAutoFocus} className="top-[8vh] max-h-[84vh] w-[calc(100%-1rem)] max-w-2xl translate-y-0 gap-0 overflow-hidden p-0 sm:w-[calc(100%-2rem)]">
          <DialogTitle className="sr-only">Search your workspace</DialogTitle>
          <DialogDescription className="sr-only">Search resources available to your account. Press Control K or Command K to open search.</DialogDescription>
          <form role="search" aria-label="Workspace search" onSubmit={handleSubmit}>
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 sm:px-5">
              <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-3">
                <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                <label className="sr-only" htmlFor="workspace-search-query">Search workspace resources</label>
                <Input
                  ref={inputRef}
                  id="workspace-search-query"
                  autoFocus
                  value={query}
                  onChange={(event) => handleQueryChange(event.target.value)}
                  placeholder="Search workspace"
                  maxLength={200}
                  className="h-control-lg min-w-0 border-0 bg-transparent px-2 shadow-none focus-visible:ring-inset"
                />
              </div>
              <Button type="submit" size="sm" disabled={!query.trim() || status === "loading"}>
                {status === "loading" ? <LoaderCircle aria-label="Searching" className="animate-spin" /> : "Search"}
              </Button>
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="icon" className="!h-[44px] !w-[44px]" aria-label="Close search"><X aria-hidden="true" /></Button>
              </DialogClose>
            </div>
          </form>
          <p className="border-b border-border bg-muted/20 px-4 py-2 text-xs text-muted-foreground sm:px-5">Search currently covers processed private documents only. Articles, research, and topics are unavailable until their source services are enabled.</p>
          <div className="max-h-[60vh] overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite">
             {status === "idle" && <p data-motion="content" className="py-6 text-center text-sm text-muted-foreground">Search your authorized workspace resources.</p>}
             {status === "loading" && <p data-motion="content" role="status" className="py-6 text-center text-sm text-muted-foreground">Searching your workspace...</p>}
             {status === "empty" && <p data-motion="content" role="status" className="py-6 text-center text-sm text-muted-foreground">No results found for &ldquo;{submittedQuery}&rdquo;.</p>}
            {status === "error" && (
              <div data-motion="content" role="alert" className="py-5 text-center">
                <p className="text-sm text-destructive">{errorMessage}</p>
                <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => void search(submittedQuery)}>Try again</Button>
              </div>
            )}
             {status === "results" && (
               <>
                  <p role="status" className="mb-3 text-xs text-muted-foreground">{results.length === 0 && nextCursor ? <>No results on this page for &ldquo;{submittedQuery}&rdquo;. More pages are available.</> : <>{results.length} {results.length === 1 ? "result" : "results"} for &ldquo;{submittedQuery}&rdquo;.</>}</p>
                <ul aria-label="Search results" className="space-y-5">
                  {searchGroups.map(({ type, label }) => {
                    const group = results.filter((result) => result.type === type);
                    if (!group.length) return null;
                    const headingId = `search-results-${type}`;
                    return <li key={type}><section aria-labelledby={headingId}>
                      <h2 id={headingId} className="type-metadata mb-2 font-semibold">{label}</h2>
                      <ul className="divide-y divide-border border-y border-border">
                        {group.map((result) => <li key={`${result.type}:${result.id}`} data-motion="content" className="px-2 py-3 transition-colors hover:bg-muted/30">
                          <article><h3 className="text-sm font-medium"><Link href={getSearchResultHref(result)} onClick={(event) => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) handleOpenChange(false); }} className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{result.title}</Link></h3>{result.snippet && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{result.snippet}</p>}</article>
                        </li>)}
                      </ul>
                    </section></li>;
                  })}
                </ul>
                 {loadingMore && <p role="status" className="mt-4 text-center text-sm text-muted-foreground">Loading more search results...</p>}
                 {moreError && <div role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-center"><p className="text-sm text-destructive">{moreError}</p><Button type="button" variant="outline" size="sm" className="mt-3" disabled={loadingMore} onClick={() => void search(submittedQuery, nextCursor ?? undefined)}>Retry loading more results</Button></div>}
                 {nextCursor && <div className="mt-4 text-center"><Button type="button" variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading more results..." : "Load more results"}</Button></div>}
               </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
