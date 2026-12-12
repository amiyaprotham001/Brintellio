import type { ReactNode } from "react";

export function AuthPanel({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return (
    <section data-motion="page" aria-labelledby="auth-title">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</p>
      <h1 id="auth-title" className="font-editorial text-3xl leading-tight tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
      <div className="mt-8">{children}</div>
    </section>
  );
}
