import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  variant?: "default" | "compact";
}

function EmptyState({ title, description, icon: Icon, action, className, variant = "default" }: EmptyStateProps) {
  return (
    <section
      aria-label={title}
      className={cn("flex flex-col", variant === "default" ? "min-h-56 items-center justify-center px-6 py-10 text-center" : "items-start border-y border-border py-5 text-left", className)}
    >
      {Icon ? <Icon aria-hidden="true" className="mb-4 size-5 text-muted-foreground" strokeWidth={1.7} /> : null}
      <h2 className="type-subheading font-editorial font-medium leading-snug">{title}</h2>
      {description ? <p className="type-body mt-2 max-w-reading text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </section>
  );
}

function UnavailableState({ description, icon = CircleAlert, ...props }: Omit<EmptyStateProps, "description"> & { description: string }) {
  return <EmptyState {...props} description={description} icon={icon} />;
}

export { EmptyState, UnavailableState };
