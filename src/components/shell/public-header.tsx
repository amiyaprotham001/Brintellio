"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { publicNavigation } from "./public-navigation";

function BrandLink({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/" onClick={onNavigate} className="group flex items-center gap-3 rounded-sm">
      <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-lg bg-primary font-editorial text-xl font-semibold text-primary-foreground shadow-soft transition-transform duration-fast group-hover:-rotate-3 motion-reduce:transition-none">
        B
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight tracking-[-0.025em]">Brintellio</span>
        <span className="mt-1 block text-[10px] leading-none tracking-[0.08em] text-muted-foreground">THINK SMART. KNOW MORE.</span>
      </span>
    </Link>
  );
}

export function PublicHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85"
      onKeyDown={(event) => {
        if (mobileOpen && event.key === "Escape") {
          setMobileOpen(false);
          document.getElementById("mobile-navigation-trigger")?.focus();
        }
      }}
    >
      <a href="#main-content" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-background px-4 py-2 text-sm font-medium shadow-popover focus:not-sr-only">Skip to content</a>
      <div className="page-container relative flex h-[4.5rem] items-center justify-between gap-5">
        <BrandLink onNavigate={() => setMobileOpen(false)} />

        <nav aria-label="Main navigation" className="hidden items-center gap-8 md:flex">
          {publicNavigation.map(({ href, label }) => (
            <Link key={href} href={href} className="rounded-sm text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground">
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex">
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/register">Create account</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="md:hidden"
            id="mobile-navigation-trigger"
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-primary-navigation"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
        </div>

        <nav
          id="mobile-primary-navigation"
          aria-label="Mobile navigation"
          hidden={!mobileOpen}
          data-motion="content"
          className="absolute inset-x-0 top-[calc(100%-1px)] z-40 border border-border bg-background p-3 shadow-popover md:hidden"
        >
          <ul className="space-y-1">
            {publicNavigation.map(({ href, label }) => (
              <li key={href}>
                <Link href={href} onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-secondary focus-visible:bg-secondary">
                  {label}
                </Link>
              </li>
            ))}
            <li className="border-t border-border pt-2 sm:hidden">
              <Link href="/login" onClick={() => setMobileOpen(false)} className="block rounded-md px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Sign in
              </Link>
            </li>
            <li className="sm:hidden">
              <Link href="/register" onClick={() => setMobileOpen(false)} className="block rounded-md bg-primary px-3 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Create account
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
