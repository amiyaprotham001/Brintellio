"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { MouseEvent } from "react";

export function HistoryBackButton() {
  function goBack(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    // History length and referrer cannot establish the previous entry's destination.
    const navigation = (window as Window & { navigation?: { currentEntry: { index: number; url?: string } | null; entries: () => { index: number; url?: string }[] } }).navigation;
    try {
      const current = navigation?.currentEntry;
      const previous = current && current.index > 0 ? navigation?.entries()[current.index - 1] : undefined;
      if (!current || current.url !== window.location.href || !previous?.url || previous.index !== current.index - 1) return;
      const url = new URL(previous.url);
      if (url.origin !== window.location.origin || (url.pathname !== "/app" && !url.pathname.startsWith("/app/"))) return;
      event.preventDefault();
      window.history.back();
    } catch {
      // Unavailable or inaccessible history falls back to the fixed parent link.
    }
  }

  const linkClass = "inline-flex min-h-[var(--control-height-lg)] items-center gap-2 rounded-sm text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return <div className="flex flex-wrap items-center gap-x-4">
    <Link href="/app/discover" onClick={goBack} className={linkClass}><ArrowLeft aria-hidden="true" className="size-4" /> Back</Link>
    <Link href="/app/discover" className={linkClass}>Discover</Link>
  </div>;
}
