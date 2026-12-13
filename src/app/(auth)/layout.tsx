import type { ReactNode } from "react";
import Link from "next/link";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main-content" tabIndex={-1} className="min-h-screen bg-background">
      <a href="#auth-content" className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-background px-4 py-2 text-sm font-medium shadow-popover focus:not-sr-only">
        Skip to sign in form
      </a>
      <div className="grid min-h-screen lg:grid-cols-[0.88fr_1.12fr]">
        <aside className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10 xl:px-20 xl:py-14">
          <div aria-hidden="true" className="absolute -right-36 top-1/4 size-[34rem] rounded-full border border-primary-foreground/15" />
          <div aria-hidden="true" className="absolute -right-20 top-[30%] size-[22rem] rounded-full border border-primary-foreground/20" />
          <Link href="/" className="relative inline-flex w-fit items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground">
            <span className="flex size-10 items-center justify-center rounded-md border border-primary-foreground/35 font-editorial text-xl font-semibold">B</span>
            <span>
              <span className="block text-sm font-semibold tracking-tight">Brintellio</span>
              <span className="mt-1 block text-[9px] tracking-[0.14em]">THINK SMART. KNOW MORE.</span>
            </span>
          </Link>
          <div className="relative max-w-lg py-16">
            <p className="mb-7 text-[11px] font-semibold uppercase tracking-[0.2em]">A more considered way to know</p>
            <p className="font-editorial text-4xl leading-[1.16] tracking-tight xl:text-5xl">Make room for the questions that move your thinking forward.</p>
            <p className="mt-6 max-w-sm text-sm leading-7">Sign in to your account to continue to your personal workspace. Availability depends on this deployment&apos;s Supabase Auth configuration.</p>
          </div>
          <p className="relative text-xs">Account access is handled by Supabase Auth when configured.</p>
        </aside>

        <section className="flex min-h-screen flex-col px-5 py-6 sm:px-8 sm:py-8 lg:px-12 xl:px-20">
          <Link href="/" className="inline-flex w-fit items-center gap-2 rounded-sm text-sm font-semibold lg:hidden">
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-md bg-primary font-editorial text-lg text-primary-foreground">B</span>
            Brintellio
          </Link>
          <div id="auth-content" tabIndex={-1} className="flex flex-1 items-center justify-center py-10 sm:py-14">
            <div className="w-full max-w-md">{children}</div>
          </div>
          <p className="text-center text-xs leading-5 text-muted-foreground">Legal pages are drafts, not effective terms or a privacy policy. See the <Link className="underline underline-offset-4 hover:text-foreground" href="/terms">terms outline</Link> and <Link className="underline underline-offset-4 hover:text-foreground" href="/privacy">privacy outline</Link>.</p>
        </section>
      </div>
    </main>
  );
}
