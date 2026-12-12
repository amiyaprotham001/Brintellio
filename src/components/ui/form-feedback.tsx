"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";

type FormSubmitButtonProps = Omit<ButtonProps, "asChild" | "children" | "disabled"> & {
  children: ReactNode;
  disabled?: boolean;
  isLoading?: boolean;
  loadingText?: string;
};

function FormSubmitButton({ children, isLoading = false, loadingText = "Saving...", className, disabled, ...props }: FormSubmitButtonProps) {
  return (
    <Button type="submit" aria-busy={isLoading || undefined} disabled={disabled || isLoading} className={className} {...props}>
      {isLoading ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}
      {isLoading ? loadingText : children}
    </Button>
  );
}

function FormSuccess({ className, children, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p role="status" aria-live="polite" data-motion="content" className={cn("text-sm font-medium text-success", className)} {...props}>
      {children}
    </p>
  );
}

export { FormSubmitButton, FormSuccess };
