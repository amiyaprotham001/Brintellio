import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, actions, className }: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("section-header border-b border-border pb-6 sm:gap-6", className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="type-metadata mb-2 font-medium text-muted-foreground">{eyebrow}</p>}
        <h1 className="type-title break-words font-editorial leading-tight tracking-tight text-balance">{title}</h1>
        {description && <p className="type-body mt-3 max-w-reading text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:max-w-[45%] sm:justify-end">{actions}</div>}
    </div>
  );
}
