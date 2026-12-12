"use client";

import { toast } from "sonner";

function notifySuccess(message = "Your changes have been saved.") {
  return toast.success(message);
}

function notifyError(message = "Something went wrong. Please try again.") {
  return toast.error(message);
}

export { notifyError, notifySuccess };
