import { TopicDetails } from "@/components/discover/topic-details";
import { decodeRouteSegment } from "@/lib/route-segment";

export default async function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  return <TopicDetails topicId={decodeRouteSegment(topicId)} />;
}
