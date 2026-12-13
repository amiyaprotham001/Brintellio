import Link from "next/link";
import { formatDiscoverTimestamp, type RelatedStory } from "@/lib/discover/contracts";

export function sourceDirectoryHref(name: string, sourceId?: string | null) {
  const anchor = sourceId ? `#source-${encodeURIComponent(sourceId)}` : "";
  return `/app/sources?q=${encodeURIComponent(name)}${anchor}`;
}

export function StorySourceLink({ name, sourceId }: { name: string | null; sourceId?: string | null }) {
  if (!name) return <>Source not provided</>;
  return <Link href={sourceDirectoryHref(name, sourceId)} className="min-w-0 max-w-full break-words underline decoration-border underline-offset-2 hover:decoration-foreground [overflow-wrap:anywhere]">{name}</Link>;
}

export function StoryDates({ publishedAt, retrievedAt }: { publishedAt: string | null; retrievedAt?: string | null }) {
  const published = formatDiscoverTimestamp(publishedAt);
  const retrieved = formatDiscoverTimestamp(retrievedAt ?? null);
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm leading-relaxed">
      <div>
        <dt className="inline font-medium text-muted-foreground">{published ? "Published " : "Publication date "}</dt>
        <dd className="inline">{published ? <time dateTime={publishedAt ?? undefined}>{published}</time> : "not provided"}</dd>
      </div>
      <div>
        <dt className="inline font-medium text-muted-foreground">Retrieval date </dt>
        <dd className="inline">{retrieved ? <time dateTime={retrievedAt ?? undefined}>{retrieved}</time> : "not provided"}</dd>
      </div>
    </dl>
  );
}

export function RelatedStoryGroup({ stories }: { stories: RelatedStory[] }) {
  if (!stories.length) return null;
  return (
    <>
      <details data-motion="disclosure" className="mt-4 border-t border-border pt-3">
        <summary className="cursor-pointer text-sm font-medium underline decoration-border underline-offset-4">Other stories grouped by Discover ({stories.length})</summary>
        <ul className="mt-2 divide-y divide-border pl-3" aria-label="Other stories grouped by Discover">
          {stories.map((story) => (
            <li key={story.id} className="py-3 first:pt-1 last:pb-1">
              <p className="text-sm leading-snug"><Link href={`/app/articles/${encodeURIComponent(story.id)}`} className="min-w-0 max-w-full break-words font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground [overflow-wrap:anywhere]">{story.title}</Link></p>
              <p className="mt-1 text-sm text-muted-foreground"><StorySourceLink name={story.sourceName} sourceId={story.sourceId} /></p>
              <div className="mt-1 text-sm text-muted-foreground"><StoryDates publishedAt={story.publishedAt} retrievedAt={story.retrievedAt} /></div>
              <p className="mt-1 text-sm text-muted-foreground">Freshness: {story.freshnessLabel ?? "not provided"}</p>
              {story.sourceUrl ? <a href={story.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm underline decoration-border underline-offset-2">Visit source website</a> : <p className="mt-1 text-sm text-muted-foreground">Source website URL not provided</p>}
              {story.articleUrl ? <a href={story.articleUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm underline decoration-border underline-offset-2">Read at source</a> : <p className="mt-1 text-sm text-muted-foreground">Original story URL not provided</p>}
            </li>
          ))}
        </ul>
      </details>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Grouping indicates an association only; it does not establish independent confirmation of the same claim.</p>
    </>
  );
}
