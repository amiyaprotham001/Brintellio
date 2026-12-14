export type RelatedStory = {
  id: string;
  title: string;
  sourceId: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  articleUrl: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
  freshnessLabel: string | null;
};

export type DiscoverStory = {
  id: string;
  title: string;
  excerpt: string | null;
  sourceId: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  articleUrl: string | null;
  publishedAt: string | null;
  retrievedAt: string | null;
  freshnessLabel: string | null;
  topicId: string | null;
  topicName: string | null;
  savedItemId: string | null;
  relatedStories: RelatedStory[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function validDate(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function encodable(value: string) {
  try { encodeURIComponent(value); return true; } catch { return false; }
}

function validRouteId(value: unknown): value is string {
  return typeof value === "string" && Boolean(value.trim()) && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/.test(value) && encodable(value);
}

export function parseRelatedStory(value: unknown): RelatedStory | null {
  if (!isRecord(value) || !validRouteId(value.id) || typeof value.title !== "string" || !value.title.trim()) return null;
  const sourceId = optionalText(value.sourceId);
  const sourceName = optionalText(value.sourceName);
  if ((sourceId && !encodable(sourceId)) || (sourceName && !encodable(sourceName))) return null;
  return {
    id: value.id,
    title: value.title,
    sourceId,
    sourceName,
    sourceUrl: safeHttpUrl(value.sourceUrl),
    articleUrl: safeHttpUrl(value.articleUrl),
    publishedAt: validDate(value.publishedAt),
    retrievedAt: validDate(value.retrievedAt),
    freshnessLabel: optionalText(value.freshnessLabel),
  };
}

export function parseDiscoverStory(value: unknown): DiscoverStory | null {
  if (!isRecord(value) || !validRouteId(value.id) || typeof value.title !== "string" || !value.title.trim()) return null;
  if (value.relatedStories != null && !Array.isArray(value.relatedStories)) return null;
  const relatedStories = Array.isArray(value.relatedStories) ? value.relatedStories.map(parseRelatedStory) : [];
  if (relatedStories.some((story) => story === null)) return null;
  const sourceId = optionalText(value.sourceId);
  const sourceName = optionalText(value.sourceName);
  const topicId = optionalText(value.topicId);
  const savedItemId = optionalText(value.savedItemId);
  if ((sourceId && !encodable(sourceId)) || (sourceName && !encodable(sourceName)) || (topicId && !validRouteId(topicId)) || (savedItemId && !validRouteId(savedItemId))) return null;

  return {
    id: value.id,
    title: value.title,
    excerpt: optionalText(value.excerpt),
    sourceId,
    sourceName,
    sourceUrl: safeHttpUrl(value.sourceUrl),
    articleUrl: safeHttpUrl(value.articleUrl),
    publishedAt: validDate(value.publishedAt),
    retrievedAt: validDate(value.retrievedAt),
    freshnessLabel: optionalText(value.freshnessLabel),
    topicId,
    topicName: optionalText(value.topicName),
    savedItemId,
    relatedStories: relatedStories as RelatedStory[],
  };
}

export function formatDiscoverDate(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

export function formatDiscoverTimestamp(value: string | null) {
  if (!value) return null;
  if (!/[Tt]\d{2}:\d{2}/.test(value)) {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
  }
  return `${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value))} UTC`;
}
