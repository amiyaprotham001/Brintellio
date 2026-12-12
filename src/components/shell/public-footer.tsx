import Link from "next/link";
import { publicFooterGroups } from "./public-navigation";

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="page-container grid gap-12 py-12 sm:py-16 md:grid-cols-[minmax(0,1.5fr)_minmax(15rem,1fr)] lg:gap-20 lg:py-20">
        <div className="max-w-xl">
          <Link href="/" className="inline-flex items-center gap-3 rounded-sm">
            <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-md bg-primary font-editorial text-lg font-semibold text-primary-foreground">B</span>
            <span className="text-sm font-semibold tracking-tight">Brintellio</span>
          </Link>
          <p className="mt-7 font-editorial text-2xl leading-snug tracking-tight sm:text-3xl">Make space for a more thoughtful way forward.</p>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">A calmer home for the ideas and information that matter.</p>
        </div>

        <div className="grid grid-cols-2 gap-8 md:grid-cols-3">
          {publicFooterGroups.map(({ label, links }) => (
            <nav key={label} aria-label={label}>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">{label}</h2>
              <ul className="mt-4 space-y-3">
                {links.map(({ href, label: linkLabel }) => (
                  <li key={href}>
                    <Link href={href} className="inline-flex items-center gap-1 text-sm text-foreground/85 transition-colors hover:text-primary">
                      {linkLabel}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-border/80">
        <div className="page-container flex flex-col gap-2 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Brintellio</p>
          <p>Think Smart. Know More.</p>
        </div>
      </div>
    </footer>
  );
}
