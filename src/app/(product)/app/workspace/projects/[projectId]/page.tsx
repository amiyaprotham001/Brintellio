import { ProjectDetailView } from "@/components/workspace/project-detail";
import { decodeRouteSegment } from "@/lib/route-segment";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ workspaceId?: string }> }) {
  const [{ projectId }, { workspaceId }] = await Promise.all([params, searchParams]);
  return <ProjectDetailView workspaceId={workspaceId ?? ""} projectId={decodeRouteSegment(projectId)} />;
}
