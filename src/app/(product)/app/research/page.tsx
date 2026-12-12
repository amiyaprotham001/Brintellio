import { ResearchDashboard } from "@/components/research/research-dashboard";

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ taskId?: string | string[] }> }) {
  const params = await searchParams;
  const candidate = Array.isArray(params.taskId) ? params.taskId[0] : params.taskId;
  const initialTaskId = candidate && /^[a-zA-Z0-9_-]{1,200}$/.test(candidate) ? candidate : undefined;
  return <ResearchDashboard initialTaskId={initialTaskId} />;
}
