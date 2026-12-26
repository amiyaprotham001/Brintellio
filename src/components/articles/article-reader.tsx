"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, Headphones, RefreshCw } from "lucide-react";
import { useAudioPlayerActions } from "@/components/audio";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { HistoryBackButton } from "@/components/shell/history-back-button";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverTimestamp, isRecord, optionalText, parseRelatedStory, safeHttpUrl, validDate, type RelatedStory } from "@/lib/discover/contracts";
import { RelatedStoryGroup, sourceDirectoryHref, StoryDates } from "@/components/discover/story-provenance";

type ArticleText = { kind: "authorized_full_text" | "permitted_excerpt"; text: string };
type ArticleSummary = { id: string; kind: string | null; text: string; origin: "ai_generated" | "source_provided"; generatedAt: string | null };
type ArticleKeyPoints = { items: string[]; origin: "ai_generated" | "source_provided" };
type ArticleExplanation = { text: string; generatedAt: string | null };
type ReaderArticle = {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  sourceUrl: string | null;
  articleUrl: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
  content: ArticleText | null;
  summaries: ArticleSummary[];
  keyPoints: ArticleKeyPoints | null;
  explanation: ArticleExplanation | null;
  savedItemId: string | null;
  relatedStories: RelatedStory[];
  audioUrl: string | null;
};

function parseArticleSummary(value: unknown): ArticleSummary | null {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.text !== "string" || (value.origin !== "ai_generated" && value.origin !== "source_provided")) return null;
  return {
    id: value.id,
    kind: optionalText(value.kind),
    text: value.text,
    origin: value.origin,
    generatedAt: validDate(value.generatedAt),
  };
}

function parseKeyPoints(value: unknown): ArticleKeyPoints | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !Array.isArray(value.items) || !value.items.every((item) => typeof item === "string") || (value.origin !== "ai_generated" && value.origin !== "source_provided")) return null;
  return { items: value.items, origin: value.origin };
}

function parseArticle(value: unknown): ReaderArticle | null {
  if (!isRecord(value)) return null;
  const data = value.data;
  if (!isRecord(data) || !isRecord(data.article)) return null;
  const article = data.article;
  if (typeof article.id !== "string" || typeof article.title !== "string") return null;
  let content: ArticleText | null = null;
  const rawContent = article.content;
  if (rawContent != null) {
    if (!isRecord(rawContent) || typeof rawContent.text !== "string" || (rawContent.kind !== "authorized_full_text" && rawContent.kind !== "permitted_excerpt")) return null;
    content = { kind: rawContent.kind, text: rawContent.text };
  }
  if (data.summaries != null && !Array.isArray(data.summaries)) return null;
  const rawSummaries = Array.isArray(data.summaries) ? data.summaries.map(parseArticleSummary) : [];
  if (rawSummaries.some((summary) => summary === null)) return null;
  const keyPoints = parseKeyPoints(data.keyPoints);
  if (data.keyPoints != null && !keyPoints) return null;
  let explanation: ArticleExplanation | null = null;
  if (data.explanation != null) {
    if (!isRecord(data.explanation) || typeof data.explanation.text !== "string" || data.explanation.origin !== "ai_generated") return null;
    explanation = { text: data.explanation.text, generatedAt: validDate(data.explanation.generatedAt) };
  }
  if (data.relatedStories != null && !Array.isArray(data.relatedStories)) return null;
  const relatedStories = Array.isArray(data.relatedStories) ? data.relatedStories.map(parseRelatedStory) : [];
  if (relatedStories.some((story) => story === null)) return null;

  return {
    id: article.id,
    title: article.title,
    author: optionalText(article.author),
    publisher: optionalText(article.publisher),
    sourceUrl: safeHttpUrl(article.sourceUrl),
    articleUrl: safeHttpUrl(article.articleUrl),
    publishedAt: validDate(article.publishedAt),
    retrievedAt: validDate(article.retrievedAt),
    content,
    summaries: rawSummaries as ArticleSummary[],
    keyPoints,
    explanation,
    savedItemId: optionalText(data.savedItemId),
    relatedStories: relatedStories as RelatedStory[],
    audioUrl: safeHttpUrl(data.audioUrl),
  };
}

function articleError(error: unknown) {
  const reason = error instanceof Error ? error.message : "request";
  if (reason === "unavailable") return "This article is unavailable or you do not have permission to read it.";
  if (reason === "session") return "Your session could not be verified. Sign in again to read this article.";
  if (reason === "response") return "The article service returned an unreadable response.";
  return "The article could not be loaded. Try again.";
}

export function ArticleReader({ articleId }: { articleId: string }) {
  const { load, play } = useAudioPlayerActions();
  const [article, setArticle] = useState<ReaderArticle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setArticle(null);
    setError("");
    void fetch(`/api/v1/articles/${encodeURIComponent(articleId)}`, { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 || response.status === 403 ? "unavailable" : response.status === 401 ? "session" : "request");
        const result = parseArticle(await response.json());
        if (!result || result.id !== articleId) throw new Error("response");
        if (controller.signal.aborted) return;
        setArticle(result);
        setStatus("ready");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(articleError(cause));
        setStatus("error");
      });
    return () => controller.abort();
  }, [articleId, refreshKey]);

  function listen() {
    if (!article?.audioUrl) return;
    load({ url: article.audioUrl, title: article.title });
    void play();
  }

  async function toggleSaved() {
    if (!article || saveBusy) return;
    setSaveBusy(true);
    setSaveError("");
    try {
      if (article.savedItemId) {
        const response = await fetch(`/api/v1/library/saved-items/${encodeURIComponent(article.savedItemId)}`, { method: "DELETE", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        if (response.status !== 204) throw new Error("unconfirmed");
        setArticle((current) => current ? { ...current, savedItemId: null } : current);
      } else {
        const response = await fetch("/api/v1/library/saved-items", {
          method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ resourceType: "article", resourceId: article.id }),
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : response.status === 401 ? "session" : response.status === 403 ? "permission" : "request");
        const payload: unknown = await response.json();
        const data = isRecord(payload) && isRecord(payload.data) ? payload.data : null;
        if (response.status !== 201 || !data || typeof data.id !== "string" || !data.id.trim()) throw new Error("unconfirmed");
        setArticle((current) => current ? { ...current, savedItemId: data.id as string } : current);
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setSaveError(reason === "session" ? "Your session could not be verified. Sign in again to save this article." : reason === "permission" ? "You do not have permission to change this saved item." : reason === "unavailable" ? "This article is no longer available to save." : "The saved-item change could not be confirmed. Refresh the article and check its library status before retrying.");
    } finally {
      setSaveBusy(false);
    }
  }

  return (
    <div className="page-container py-page">
      <div className="mb-5"><HistoryBackButton /></div>

      {status === "loading" && <div className="reading-column mx-auto"><h1 className="type-title font-editorial">Article</h1><div role="status" className="mt-5"><span className="sr-only">Loading article...</span><div aria-hidden="true" className="motion-safe:animate-pulse"><div className="h-3 w-28 rounded bg-muted" /><div className="mt-5 h-10 w-4/5 rounded bg-muted" /><div className="mt-4 h-4 w-1/2 rounded bg-muted" /><div className="mt-8 border-t border-border pt-7"><div className="h-4 w-full rounded bg-muted" /><div className="mt-4 h-4 w-full rounded bg-muted" /><div className="mt-4 h-4 w-3/4 rounded bg-muted" /></div></div></div></div>}
      {status === "error" && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-8 text-center"><h1 className="font-editorial text-xl">Article could not be loaded</h1><p className="text-body mt-2">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}><RefreshCw aria-hidden="true" /> Try again</Button></div>}

      {status === "ready" && article && <>
        <article className="reading-column mx-auto">
          <PageHeader eyebrow="Article reader" title={article.title} description={article.author ? `By ${article.author}` : "Author information not provided."} actions={(
            <div className="flex flex-wrap gap-2">
              {article.articleUrl ? <Button asChild variant="outline"><a href={article.articleUrl} target="_blank" rel="noreferrer">Read original</a></Button> : <span className="self-center text-xs text-muted-foreground">Original article URL not provided</span>}
              {article.audioUrl && <Button type="button" variant="outline" onClick={listen}><Headphones aria-hidden="true" /> Listen</Button>}
              {article.savedItemId
                ? <ConfirmationDialog trigger={<Button type="button" variant="outline" disabled={saveBusy} aria-label={`Remove ${article.title} from saved items`}><Bookmark aria-hidden="true" className="fill-current" />Saved</Button>} title="Remove saved article?" description="This removes the article from your personal library. The source article will not be deleted." confirmLabel="Remove saved article" onConfirm={toggleSaved} />
                : <Button type="button" variant="outline" onClick={() => void toggleSaved()} disabled={saveBusy}><Bookmark aria-hidden="true" />{saveBusy ? "Saving..." : "Save article"}</Button>}
            </div>
          )} />
          {saveError && <p role="alert" className="mt-3 text-sm text-destructive">{saveError}</p>}

          <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-3 border-b border-border pb-5 text-sm sm:grid-cols-2">
            <div><dt className="font-medium text-muted-foreground">Source</dt><dd className="mt-0.5">{article.publisher ? <Link href={sourceDirectoryHref(article.publisher)} className="break-words underline decoration-border underline-offset-2">{article.publisher}</Link> : "Not provided"}</dd></div>
            <div><dt className="font-medium text-muted-foreground">Publisher website</dt><dd className="mt-0.5">{article.sourceUrl ? <a href={article.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2">Visit source website</a> : "URL not provided"}</dd></div>
            <div className="sm:col-span-2">
              <dt className="sr-only">Article dates</dt>
              <dd><StoryDates publishedAt={article.publishedAt} retrievedAt={article.retrievedAt} /></dd>
            </div>
          </dl>

          {article.content ? <section aria-label="Article text" className="mt-7">
            <p className="mb-4 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{article.content.kind === "authorized_full_text" ? "Authorized article text" : "Permitted excerpt"}</p>
            <div dir="auto" className="type-article whitespace-pre-wrap text-foreground">{article.content.text}</div>
            {article.content.kind === "permitted_excerpt" && <aside aria-label="Excerpt access limitation" className="type-caption mt-5 rounded-md border border-border bg-muted/20 px-4 py-3">This is a permitted excerpt, not the complete article. The original publisher retains the full content.</aside>}
          </section> : <section aria-label="Article text" className="mt-7 rounded-md border border-border px-4 py-6">
            <h2 className="font-editorial text-lg">Article text unavailable</h2>
            <p className="type-body mt-2 text-muted-foreground">No authorized full text or excerpt was provided. Brintellio does not retrieve or reproduce unavailable publisher content.</p>
          </section>}

          <section aria-labelledby="article-annotations-heading" className="mt-8 rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
            <h2 id="article-annotations-heading" className="font-editorial text-lg tracking-tight">Notes and highlights</h2>
            <p className="type-ui mt-2 leading-relaxed text-muted-foreground">Attach personal notes or highlights to this article. The library checks your access before saving either resource.</p>
            <Button asChild type="button" variant="outline" className="mt-3"><Link href={`/app/notes?resourceType=article&resourceId=${encodeURIComponent(article.id)}`}>Open Notes &amp; Highlights</Link></Button>
          </section>

          <div className="mt-10 space-y-7">
            <section aria-labelledby="article-summary-heading" className="rounded-lg border border-border bg-muted/30 p-4 sm:p-5">
              <h2 id="article-summary-heading" className="font-editorial text-xl tracking-tight">Summary</h2>
              {article.summaries.length ? article.summaries.map((summary) => <div key={summary.id} className={`mt-4 rounded-md border p-4 ${summary.origin === "ai_generated" ? "border-primary/20 bg-primary/5" : "border-border bg-card"}`}>
                <h3 className="text-sm font-semibold">{summary.origin === "ai_generated" ? "AI-generated summary" : "Summary from source"}{summary.kind ? <span className="font-normal text-muted-foreground"> · {summary.kind}</span> : ""}</h3>
                <p className="type-body mt-2 leading-relaxed">{summary.text}</p>
                {summary.origin === "ai_generated" && <p className="type-caption mt-3 border-t border-primary/15 pt-3">Generated interpretation, separate from the source’s original content.</p>}
                {summary.generatedAt && <p className="type-metadata mt-2">Generated {formatDiscoverTimestamp(summary.generatedAt)}</p>}
              </div>) : <p className="mt-2 text-sm text-muted-foreground">No summary was returned. Summary generation is not available from this reader.</p>}
            </section>

            <section aria-labelledby="article-keypoints-heading">
              <h2 id="article-keypoints-heading" className="font-editorial text-xl tracking-tight">Key points</h2>
              {article.keyPoints?.items.length ? <><p className="mt-2 text-sm font-medium text-muted-foreground">{article.keyPoints.origin === "ai_generated" ? "AI-generated key points" : "Key points from source"}</p><ul className="type-body mt-3 list-disc space-y-2 pl-5">{article.keyPoints.items.map((point, index) => <li key={`${index}-${point}`}>{point}</li>)}</ul></> : <p className="text-ui mt-2 text-muted-foreground">No key points are available.</p>}
            </section>

            <section aria-labelledby="article-explanation-heading" className={`rounded-lg border p-4 sm:p-5 ${article.explanation ? "border-primary/20 bg-primary/5" : "border-border bg-card"}`}>
              <h2 id="article-explanation-heading" className="font-editorial text-xl tracking-tight">AI explanation</h2>
              {article.explanation ? <><p className="type-metadata mt-2 font-semibold uppercase tracking-[0.1em] text-primary">AI-generated explanation</p><p className="type-body mt-2">{article.explanation.text}</p>{article.explanation.generatedAt && <p className="type-metadata mt-2 text-muted-foreground">Generated {formatDiscoverTimestamp(article.explanation.generatedAt)}</p>}</> : <p className="text-ui mt-2 text-muted-foreground">No AI explanation is available for this article.</p>}
            </section>

            <section aria-labelledby="related-articles-heading" className="border-t border-border pt-5">
              <h2 id="related-articles-heading" className="font-editorial text-xl tracking-tight">Related stories</h2>
              {article.relatedStories.length ? <div className="mt-2"><RelatedStoryGroup stories={article.relatedStories} /></div> : <p className="text-ui mt-2 text-muted-foreground">No related stories are available.</p>}
            </section>
          </div>
        </article>
      </>}
    </div>
  );
}
