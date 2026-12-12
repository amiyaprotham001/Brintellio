"use client";

import { useState } from "react";
import { ArrowDownLeft, Search } from "lucide-react";

export interface DashboardSearchItem {
  title: string;
  section: string;
  sectionId: string;
}

export function DashboardSearch({ items }: { items: DashboardSearchItem[] }) {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const results = submittedQuery
    ? items.filter((item) => `${item.title} ${item.section}`.toLowerCase().includes(submittedQuery.toLowerCase()))
    : [];

  return (
    <div className="relative w-full max-w-xl">
      <form onSubmit={(event) => { event.preventDefault(); setSubmittedQuery(query.trim()); }} role="search" aria-label="Search example dashboard content">
        <label htmlFor="dashboard-search" className="sr-only">Search example dashboard content</label>
        <div className="flex h-12 items-center gap-3 rounded-md border border-input bg-card px-4 shadow-soft focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
          <Search aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
          <input id="dashboard-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search example content" className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0 md:text-sm" />
          <button type="submit" className="shrink-0 rounded-sm text-xs font-semibold text-primary hover:underline">Search</button>
        </div>
      </form>
      {submittedQuery && (
        <div className="absolute left-0 right-0 top-full z-20 mt-2 rounded-md border bg-popover p-2 text-popover-foreground shadow-popover">
          <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">{results.length ? `${results.length} example ${results.length === 1 ? "result" : "results"}` : "No examples found. Try another search."}</p>
          {results.length > 0 && <ul>{results.map((item, index) => <li key={`${item.sectionId}-${index}`}><a href={`#${item.sectionId}`} onClick={() => setSubmittedQuery("")} className="flex items-center justify-between gap-3 rounded-sm px-2 py-2 text-sm hover:bg-secondary"><span className="min-w-0"><span className="block truncate font-medium">{item.title}</span><span className="block text-xs text-muted-foreground">{item.section}</span></span><ArrowDownLeft aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></a></li>)}</ul>}
          <button type="button" onClick={() => setSubmittedQuery("")} className="mt-1 rounded-sm px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">Close results</button>
        </div>
      )}
    </div>
  );
}
