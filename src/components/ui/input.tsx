"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  controlSize?: "sm" | "default" | "lg";
};

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, controlSize = "default", ...props }, ref) => (
  <input
    type={type}
    className={cn(
      "flex w-full rounded-md border border-input bg-background px-3 py-2 text-base text-foreground transition-colors duration-fast ease-brand hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:border-disabled disabled:bg-disabled disabled:text-disabled-foreground disabled:placeholder:text-disabled-foreground aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive md:text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground motion-reduce:transition-none",
      controlSize === "sm" ? "h-control-sm" : controlSize === "lg" ? "h-control-lg" : "h-control",
      className,
    )}
    ref={ref}
    {...props}
  />
));
Input.displayName = "Input";

export { Input };
