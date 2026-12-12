import { TopicDetails } from "@/components/discover/topic-details";

export default async function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  return <TopicDetails topicId={topicId} />;
}
