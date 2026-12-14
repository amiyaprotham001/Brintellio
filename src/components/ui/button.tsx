"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-fast ease-brand active:scale-[0.985] aria-[pressed=true]:ring-2 aria-[pressed=true]:ring-inset aria-[pressed=true]:ring-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:border-disabled disabled:bg-disabled disabled:text-disabled-foreground disabled:shadow-none disabled:active:scale-100 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 motion-reduce:transition-none motion-reduce:active:scale-100",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-active",
        outline: "border border-border-strong bg-transparent hover:bg-accent-hover hover:text-accent-foreground active:bg-accent-active",
        ghost: "hover:bg-accent-hover hover:text-accent-foreground active:bg-accent-active",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive-hover active:bg-destructive-active",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-control px-4 py-2",
        sm: "h-control-sm rounded-md px-3",
        lg: "h-control-lg rounded-md px-6",
        icon: "h-control-lg w-control-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> &
  VariantProps<typeof buttonVariants> &
  ({ asChild?: false; disabled?: boolean } | { asChild: true; disabled?: never });

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Component = asChild ? Slot : "button";

    return <Component className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
