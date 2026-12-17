import { createHash } from "node:crypto";
import { z } from "zod";
import type { NormalizationContext } from "./provider-types.js";

const safeUrlSchema = z.string().url().refine((value) => {
  const url = new URL(value);
  return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
}, "Expected an HTTP(S) URL without credentials.");

export const sourceDateSchema = z.discriminatedUnion("precision", [
  z.object({ precision: z.literal("date"), value: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }) }).strict(),
  z.object({ precision: z.literal("instant"), value: z.string().datetime({ offset: true }) }).strict(),
]);

export const canonicalContentSchema = z.object({
  providerId: z.string().min(1).max(120),
  providerRecordId: z.string().min(1).max(512),
  sourceUrl: safeUrlSchema.nullable(),
  canonicalUrl: safeUrlSchema.nullable(),
  doi: z.string().min(1).max(512).nullable(),
  externalId: z.string().min(1).max(512).nullable(),
  title: z.string().trim().min(1).max(2_000),
  authors: z.array(z.string().trim().min(1).max(500)).max(500),
  publisher: z.string().trim().max(500).nullable(),
  language: z.string().regex(/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2}|-\d{3})?$/).nullable(),
  contentType: z.enum(["news_article", "scholarly_work", "dataset", "statistical_observation", "knowledge_entity", "document", "other"]),
  abstract: z.string().max(100_000).nullable(),
  snippet: z.string().max(20_000).nullable(),
  fullTextStatus: z.enum(["available", "unavailable", "link_only", "not_checked"]),
  fullTextUrl: safeUrlSchema.nullable(),
  licenseId: z.string().trim().max(500).nullable(),
  licenseUrl: safeUrlSchema.nullable(),
  licenseReviewStatus: z.enum(["approved", "denied", "pending", "UNVERIFIED"]),
  licensePermissions: z.object({ store: z.boolean(), display: z.boolean(), summarize: z.boolean() }).strict().nullable(),
  attribution: z.string().max(4_000).nullable(),
  eventDate: sourceDateSchema.nullable(),
  originalPublicationDate: sourceDateSchema.nullable(),
  lastUpdatedDate: sourceDateSchema.nullable(),
  ingestedAt: z.string().datetime({ offset: true }),
  retrievedAt: z.string().datetime({ offset: true }),
  sourceConfidence: z.number().min(0).max(1).nullable(),
  provenance: z.object({
    retrievalMethod: z.enum(["api", "rss"]),
    sourceFields: z.array(z.string().trim().min(1).max(120)).max(200),
    confidenceBasis: z.string().trim().max(1_000).nullable(),
  }).strict(),
  sourceVersion: z.string().max(512).nullable(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict();

export type CanonicalContentRecord = z.infer<typeof canonicalContentSchema>;

export function normalizeLanguageCode(value: string | null | undefined): string | null {
  const language = value?.trim();
  if (!language) return null;
  const folded = language.normalize("NFKC").toLowerCase();
  if (["bangla", "bengali", "বাংলা", "bn-bd", "bn-in"].includes(folded)) {
    if (folded === "bn-bd") return "bn-BD";
    if (folded === "bn-in") return "bn-IN";
    return "bn";
  }
  try {
    const [canonical] = Intl.getCanonicalLocales(language.replaceAll("_", "-"));
    if (!canonical) return null;
    const [primary, ...subtags] = canonical.split("-");
    return [primary?.toLowerCase(), ...subtags.map((tag) => tag.length === 2 ? tag.toUpperCase() : tag)].filter(Boolean).join("-");
  } catch {
    return null;
  }
}

export function parseSourceDate(value: string | null | undefined): CanonicalContentRecord["eventDate"] {
  const input = value?.trim();
  if (!input) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const date = new Date(`${input}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input
      ? null
      : { precision: "date", value: input };
  }

  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(input)) return null;
  const instant = new Date(input);
  return Number.isNaN(instant.getTime())
    ? null
    : { precision: "instant", value: instant.toISOString() };
}

export function normalizeDoi(value: string | null | undefined): string | null {
  const doi = value?.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").toLowerCase();
  return doi && /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : null;
}

export function canonicalizeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null;
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
      if (/^(utm_[\w-]+|fbclid|gclid|mc_cid|mc_eid)$/i.test(name)) url.searchParams.delete(name);
    }
    url.searchParams.sort();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeText(value: string | null | undefined) {
  return value?.normalize("NFC").replace(/\s+/gu, " ").trim() ?? "";
}

export function normalizedContentHash(record: Pick<CanonicalContentRecord,
  "title" | "authors" | "publisher" | "abstract" | "snippet" | "originalPublicationDate">): string | null {
  const abstract = normalizeText(record.abstract);
  const snippet = normalizeText(record.snippet);
  if (!abstract && !snippet) return null;

  const normalized = JSON.stringify({
    title: normalizeText(record.title),
    authors: record.authors.map(normalizeText),
    publisher: normalizeText(record.publisher),
    abstract,
    snippet,
    originalPublicationDate: record.originalPublicationDate,
  });
  return createHash("sha256").update(normalized).digest("hex");
}

export function finalizeCanonicalRecord(
  record: Omit<CanonicalContentRecord, "providerId" | "retrievedAt" | "ingestedAt" | "contentHash">,
  context: NormalizationContext,
): CanonicalContentRecord {
  const prepared = {
    ...record,
    providerId: context.providerId,
    retrievedAt: context.retrievedAt,
    ingestedAt: context.ingestedAt,
    contentHash: null,
  };
  const parsed = canonicalContentSchema.parse(prepared);
  return canonicalContentSchema.parse({ ...parsed, contentHash: normalizedContentHash(parsed) });
}

export function mayUseFullText(record: CanonicalContentRecord, usage: "store" | "display" | "summarize"): boolean {
  return record.fullTextStatus === "available"
    && record.licenseReviewStatus === "approved"
    && Boolean(record.licenseId || record.licenseUrl)
    && record.licensePermissions?.[usage] === true;
}
