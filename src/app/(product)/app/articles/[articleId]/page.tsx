import { ArticleReader } from "@/components/articles/article-reader";

export default async function ArticlePage({ params }: { params: Promise<{ articleId: string }> }) {
  const { articleId } = await params;
  return <ArticleReader articleId={articleId} />;
}
