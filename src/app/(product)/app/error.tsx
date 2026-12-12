"use client";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";

export default function ApplicationError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-container py-12">
      <ErrorState title="The workspace could not be loaded" description="This part of your workspace is temporarily unavailable. Try loading it again." action={<Button type="button" onClick={reset}>Try again</Button>} />
    </div>
  );
}
