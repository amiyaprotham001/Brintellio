import type { ReactNode } from "react";

export function AuthPanel({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children: ReactNode }) {
  return (
    <section data-motion="page" aria-labelledby="auth-title" aria-describedby="auth-description" className="border-t border-border pt-6 sm:pt-8">
      <p className="type-metadata mb-4 flex items-center gap-2 font-medium text-muted-foreground"><span aria-hidden="true" className="h-px w-6 bg-primary" />{eyebrow}</p>
      <h1 id="auth-title" className="type-title text-balance">{title}</h1>
      <p id="auth-description" className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
      <div className="mt-8">{children}</div>
    </section>
  );
}
