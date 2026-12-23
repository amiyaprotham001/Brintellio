import { ResearchDashboard } from "@/components/research/research-dashboard";
import { isNavigableResearchTaskId } from "@/lib/research-task-id";
import { canSubmitProductTask } from "@/lib/api/submission-readiness";

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ taskId?: string | string[] }> }) {
  const params = await searchParams;
  const candidate = Array.isArray(params.taskId) ? params.taskId[0] : params.taskId;
  const initialTaskId = isNavigableResearchTaskId(candidate) ? candidate : undefined;
  return <ResearchDashboard initialTaskId={initialTaskId} submissionAvailable={await canSubmitProductTask("research")} />;
}
