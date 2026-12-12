"use client";

import { ArrowLeft } from "lucide-react";

export function HistoryBackButton() {
  return <button type="button" onClick={() => window.history.back()} className="inline-flex min-h-[var(--control-height-lg)] items-center gap-2 rounded-sm text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <ArrowLeft aria-hidden="true" className="size-4" /> Back
  </button>;
}
