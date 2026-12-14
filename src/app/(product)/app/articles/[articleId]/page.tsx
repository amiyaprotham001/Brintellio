import { ArticleReader } from "@/components/articles/article-reader";
import { decodeRouteSegment } from "@/lib/route-segment";

export default async function ArticlePage({ params }: { params: Promise<{ articleId: string }> }) {
  const { articleId } = await params;
  return <ArticleReader articleId={decodeRouteSegment(articleId)} />;
}
