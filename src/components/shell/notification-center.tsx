"use client";

import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function NotificationCenter() {
  return (
    <Dialog>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <Button type="button" variant="ghost" size="icon" aria-label="Notifications" className="!h-[44px] !w-[44px]">
              <Bell aria-hidden="true" />
            </Button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent>Notifications</TooltipContent>
      </Tooltip>
      <DialogContent className="max-w-sm">
        <DialogTitle>Notifications</DialogTitle>
        <DialogDescription role="status" className="text-sm leading-relaxed">
          Notifications are unavailable in this interface. No notifications have been loaded.
        </DialogDescription>
      </DialogContent>
    </Dialog>
  );
}
