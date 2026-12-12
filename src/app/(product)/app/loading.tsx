import { Skeleton } from "@/components/ui/skeleton";

export default function ApplicationLoading() {
  return (
    <div className="page-container py-10 sm:py-14" role="status" aria-label="Loading workspace">
      <span className="sr-only">Loading workspace</span>
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-4 h-10 w-72 max-w-full" />
      <Skeleton className="mt-4 h-4 w-96 max-w-full" />
      <Skeleton className="mt-9 h-32 w-full max-w-3xl" />
    </div>
  );
}
