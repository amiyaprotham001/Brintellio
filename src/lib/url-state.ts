"use client";

import { useCallback, useEffect, useState } from "react";

export const MAX_URL_PAGE = 20;

export function parseUrlPage(search: string) {
  const params = new URLSearchParams(search);
  const rawPage = params.get("page");
  if (rawPage === null) return { page: 1, needsCorrection: false };
  const page = Number(rawPage);
  if (Number.isSafeInteger(page) && page > 1 && page <= MAX_URL_PAGE) return { page, needsCorrection: false };
  return { page: 1, needsCorrection: true };
}

export function setUrlPage(params: URLSearchParams, page: number) {
  if (page <= 1) params.delete("page");
  else params.set("page", String(Math.min(page, MAX_URL_PAGE)));
}

export function useBrowserUrlState() {
  const [search, setSearch] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const syncFromLocation = () => {
      setSearch(window.location.search);
      setReady(true);
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, []);

  const writeSearchParams = useCallback((params: URLSearchParams, mode: "push" | "replace" = "push") => {
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) window.history[mode === "push" ? "pushState" : "replaceState"](null, "", nextUrl);
    setSearch(window.location.search);
    setReady(true);
  }, []);

  return { search, ready, writeSearchParams };
}

export async function fetchCursorPages<T extends { nextCursor: string | null }>(
  requestedPage: number,
  fetchPage: (cursor: string | null) => Promise<T>,
  mergePages: (current: T, incoming: T) => T,
) {
  let result = await fetchPage(null);
  let loadedPages = 1;
  const seenCursors = new Set<string>();

  while (loadedPages < requestedPage) {
    const cursor = result.nextCursor;
    if (!cursor || seenCursors.has(cursor)) break;
    seenCursors.add(cursor);
    result = mergePages(result, await fetchPage(cursor));
    loadedPages += 1;
  }

  return { result, loadedPages, cursorLoop: Boolean(result.nextCursor && seenCursors.has(result.nextCursor)) };
}
