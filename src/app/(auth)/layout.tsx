import type { ReactNode } from "react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" tabIndex={-1} className="min-h-screen bg-background">
      <a href="#auth-content" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-background px-4 py-2 text-sm font-medium shadow-popover focus:not-sr-only">
        Skip to account form
      </a>
      <div className="grid min-h-screen lg:grid-cols-[0.88fr_1.12fr]">
        <aside className="hidden border-r border-border bg-surface-inset lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10 xl:px-20 xl:py-14">
          <Link href="/" className="inline-flex w-fit items-center gap-3 rounded-sm">
            <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-md bg-primary font-editorial text-xl font-semibold text-primary-foreground">B</span>
            <span>
              <span className="block text-sm font-semibold tracking-tight">Brintellio</span>
              <span className="mt-1 block text-[9px] tracking-[0.14em]">THINK SMART. KNOW MORE.</span>
            </span>
          </Link>
          <div className="max-w-lg py-12">
            <p className="type-metadata font-medium text-muted-foreground">The evidence desk</p>
            <p className="mt-4 font-editorial text-4xl leading-[1.16] tracking-tight xl:text-5xl">A clearer path from sources to understanding.</p>
            <p className="mt-6 max-w-sm text-sm leading-7 text-muted-foreground">A personal workspace for your projects, with research tools available as services are connected.</p>
            <ol className="editorial-list mt-8 max-w-sm text-sm text-muted-foreground">
              <li className="py-3">01 <span className="ml-4 text-foreground">Organize projects</span></li>
              <li className="py-3">02 <span className="ml-4 text-foreground">Explore workspace areas</span></li>
              <li className="py-3">03 <span className="ml-4 text-foreground">Check service availability</span></li>
            </ol>
          </div>
          <p className="text-xs text-muted-foreground">Account access is handled by Supabase Auth when configured.</p>
        </aside>

        <section className="flex min-h-screen flex-col px-5 py-6 sm:px-8 sm:py-8 lg:px-12 xl:px-20">
          <Link href="/" className="inline-flex w-fit items-center gap-2 rounded-sm text-sm font-semibold lg:hidden">
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-md bg-primary font-editorial text-lg text-primary-foreground">B</span>
            Brintellio
          </Link>
          <div id="auth-content" tabIndex={-1} className="flex flex-1 items-start justify-center py-10 sm:items-center sm:py-14">
            <div className="w-full max-w-md">{children}</div>
          </div>
          <p className="text-center text-xs leading-5 text-muted-foreground">Legal pages are drafts, not effective terms or a privacy policy. See the <Link className="underline underline-offset-4 hover:text-foreground" href="/terms">terms outline</Link> and <Link className="underline underline-offset-4 hover:text-foreground" href="/privacy">privacy outline</Link>.</p>
        </section>
      </div>
    </main>
  );
}
