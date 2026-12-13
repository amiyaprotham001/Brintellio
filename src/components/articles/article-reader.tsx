"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Headphones, LoaderCircle, RefreshCw } from "lucide-react";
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
  const rawSummaries = Array.isArray(data.summaries) ? data.summaries.map(parseArticleSummary) : [];
  if (rawSummaries.some((summary) => summary === null)) return null;
  const keyPoints = parseKeyPoints(data.keyPoints);
  if (data.keyPoints != null && !keyPoints) return null;
  let explanation: ArticleExplanation | null = null;
  if (data.explanation != null) {
    if (!isRecord(data.explanation) || typeof data.explanation.text !== "string" || data.explanation.origin !== "ai_generated") return null;
    explanation = { text: data.explanation.text, generatedAt: validDate(data.explanation.generatedAt) };
  }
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
  const [refreshKey, setRefreshKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [readingProgress, setReadingProgress] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setArticle(null);
    setError("");
    void fetch(`/api/v1/articles/${encodeURIComponent(articleId)}`, { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 || response.status === 403 ? "unavailable" : response.status === 401 ? "session" : "request");
        const result = parseArticle(await response.json());
        if (!result) throw new Error("response");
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

  useEffect(() => {
    if (!article?.content) return;
    const updateProgress = () => {
      const body = bodyRef.current;
      if (!body) return;
      const height = body.offsetHeight;
      const progress = height > 0
        ? Math.min(100, Math.max(0, ((window.innerHeight - body.getBoundingClientRect().top) / height) * 100))
        : 0;
      setReadingProgress(Math.round(progress));
    };
    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, [article?.content]);

  async function toggleSave() {
    if (!article || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError("");
    setSaveNotice("");
    try {
      if (article.savedItemId) {
        const response = await fetch(`/api/v1/library/saved-items/${encodeURIComponent(article.savedItemId)}`, { method: "DELETE", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : "request");
        setArticle((current) => current ? { ...current, savedItemId: null } : current);
        setSaveNotice("Article removed from saved items.");
      } else {
        const response = await fetch("/api/v1/library/saved-items", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ resourceType: "article", resourceId: article.id }),
        });
        if (!response.ok) throw new Error(response.status === 404 ? "unavailable" : "request");
        const result: unknown = await response.json();
        const data = isRecord(result) && isRecord(result.data) ? result.data : null;
        if (!data || typeof data.id !== "string") throw new Error("response");
        setArticle((current) => current ? { ...current, savedItemId: data.id as string } : current);
        setSaveNotice("Article saved.");
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setSaveError(reason === "unavailable" ? "Saving is not connected yet. No changes were made." : reason === "response" ? "The save service returned an unreadable response. No changes were made." : "This article could not be saved. No changes were made.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function listen() {
    if (!article?.audioUrl) return;
    load({ url: article.audioUrl, title: article.title });
    void play();
  }

  return (
    <div className="page-container py-page">
      <div className="mb-5"><HistoryBackButton /></div>

      {status === "loading" && <p role="status" className="rounded-md border border-border px-4 py-9 text-center text-ui leading-relaxed text-muted-foreground">Loading article...</p>}
      {status === "error" && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-8 text-center"><h1 className="font-editorial text-xl">Article could not be loaded</h1><p className="text-body mt-2">{error}</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((key) => key + 1)}><RefreshCw aria-hidden="true" /> Try again</Button></div>}

      {status === "ready" && article && <>
        <article className="reading-column mx-auto">
          <PageHeader eyebrow="Article reader" title={article.title} description={article.author ? `By ${article.author}` : "Author information not provided."} actions={(
            <div className="flex flex-wrap gap-2">
              {article.articleUrl ? <Button asChild variant="outline"><a href={article.articleUrl} target="_blank" rel="noreferrer">Read original</a></Button> : <span className="self-center text-xs text-muted-foreground">Original article URL not provided</span>}
              {article.audioUrl && <Button type="button" variant="outline" onClick={listen}><Headphones aria-hidden="true" /> Listen</Button>}
              {article.savedItemId ? <ConfirmationDialog trigger={<Button type="button" variant="outline" aria-label={saving ? "Removing article" : "Remove article from saved items"} disabled={saving}><Bookmark aria-hidden="true" className="fill-current" />{saving ? "Removing..." : "Saved"}</Button>} title="Remove article from your library?" description="This removes the saved reference from your private library. The article itself is not deleted." confirmLabel="Remove saved article" onConfirm={() => void toggleSave()} /> : <Button type="button" variant="outline" aria-label={saving ? "Saving article" : "Save article"} onClick={() => void toggleSave()} disabled={saving}>{saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bookmark aria-hidden="true" />}{saving ? "Saving..." : "Save"}</Button>}
            </div>
          )} />

          {article.content && <div className="sticky top-[var(--header-height)] z-20 -mx-4 mb-5 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:mx-0 lg:px-0">
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted-foreground"><span>Reading progress</span><span>{readingProgress}%</span></div>
            <progress className="mt-1 block h-1.5 w-full overflow-hidden rounded-full accent-primary" aria-label="Reading progress" value={readingProgress} max={100} />
          </div>}

          <dl className="mt-5 grid gap-x-6 gap-y-3 border-b border-border pb-5 text-sm sm:grid-cols-2">
            <div><dt className="font-medium text-muted-foreground">Source</dt><dd className="mt-0.5">{article.publisher ? <Link href={sourceDirectoryHref(article.publisher)} className="break-words underline decoration-border underline-offset-2">{article.publisher}</Link> : "Not provided"}</dd></div>
            <div><dt className="font-medium text-muted-foreground">Publisher website</dt><dd className="mt-0.5">{article.sourceUrl ? <a href={article.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-border underline-offset-2">Visit source website</a> : "URL not provided"}</dd></div>
            <div className="sm:col-span-2">
              <dt className="sr-only">Article dates</dt>
              <dd><StoryDates publishedAt={article.publishedAt} retrievedAt={article.retrievedAt} /></dd>
            </div>
          </dl>

          {article.content ? <section aria-label="Article text" className="mt-7">
            <p className="mb-4 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{article.content.kind === "authorized_full_text" ? "Authorized article text" : "Permitted excerpt"}</p>
            <div ref={bodyRef} dir="auto" className="type-article whitespace-pre-wrap text-foreground">{article.content.text}</div>
            {article.content.kind === "permitted_excerpt" && <aside aria-label="Excerpt access limitation" className="type-caption mt-5 rounded-md border border-border bg-muted/20 px-4 py-3">This is a permitted excerpt, not the complete article. The original publisher retains the full content.</aside>}
          </section> : <section aria-label="Article text" className="mt-7 rounded-md border border-border px-4 py-6">
            <h2 className="font-editorial text-lg">Article text unavailable</h2>
            <p className="type-body mt-2 text-muted-foreground">No authorized full text or excerpt was provided. Brintellio does not retrieve or reproduce unavailable publisher content.</p>
          </section>}

          <section aria-labelledby="article-annotations-heading" className="mt-8 rounded-lg border border-border bg-muted/20 p-4 sm:p-5">
            <h2 id="article-annotations-heading" className="font-editorial text-lg tracking-tight">Notes and highlights</h2>
            <p className="type-ui mt-2 leading-relaxed text-muted-foreground">Create a personal note or preserve an exact source excerpt with its reference. Annotation changes appear only after the service confirms them.</p>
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
              </div>) : <p className="mt-2 text-sm text-muted-foreground">No summary is available for this article.</p>}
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
          {saveError && <p role="alert" className="mt-5 text-sm text-destructive">{saveError}</p>}
          {saveNotice && <p className="sr-only" role="status">{saveNotice}</p>}
        </article>
      </>}
    </div>
  );
}
