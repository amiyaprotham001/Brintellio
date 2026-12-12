import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

function ErrorState({
  title = "This could not be loaded",
  description = "This view could not be loaded. Try again shortly.",
  action,
  className,
}: ErrorStateProps) {
  return (
    <section
      role="alert"
      className={cn("flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center", className)}
    >
      <AlertCircle aria-hidden="true" className="mb-4 size-5 text-destructive" strokeWidth={1.7} />
      <h2 className="type-subheading font-editorial font-medium leading-snug">{title}</h2>
      <p className="type-body mt-2 max-w-reading text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </section>
  );
}

export { ErrorState };
