"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  Dialog as Drawer,
  DialogClose as DrawerClose,
  DialogDescription as DrawerDescription,
  DialogFooter as DrawerFooter,
  DialogHeader as DrawerHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle as DrawerTitle,
  DialogTrigger as DrawerTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const DrawerContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { side?: "left" | "right" | "bottom" }
>(({ className, children, side = "right", ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      data-motion="drawer"
      data-side={side}
      className={cn(
        "fixed z-50 flex flex-col gap-4 overflow-y-auto border bg-popover p-6 text-popover-foreground shadow-dialog outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        side === "bottom" ? "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-lg border-x-0 border-b-0" : "inset-y-0 h-dvh w-[min(24rem,calc(100%-2rem))] border-y-0",
        side === "left" && "left-0 border-l-0",
        side === "right" && "right-0 border-r-0",
        className,
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 inline-flex h-control-lg w-control-lg items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover">
        <X aria-hidden="true" className="size-4" />
        <span className="sr-only">Close drawer</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
DrawerContent.displayName = "DrawerContent";

export { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle, DrawerTrigger };
