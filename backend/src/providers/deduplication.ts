import type { CanonicalContentRecord } from "./canonical.js";
import { canonicalizeUrl, normalizeDoi } from "./canonical.js";

export type RecordComparison = "duplicate" | "new_version" | "new_record";

export function identityKeys(record: CanonicalContentRecord): string[] {
  const keys: string[] = [];
  const doi = normalizeDoi(record.doi);
  const url = canonicalizeUrl(record.canonicalUrl);
  if (doi) keys.push(`doi:${doi}`);
  if (url) keys.push(`url:${url}`);
  if (record.providerRecordId) keys.push(`provider:${record.providerId}:${record.providerRecordId}`);
  if (record.contentHash) keys.push(`content:${record.contentHash}`);
  return [...new Set(keys)];
}

export function compareRecords(existing: CanonicalContentRecord, candidate: CanonicalContentRecord): RecordComparison {
  const existingKeys = new Set(identityKeys(existing));
  const sharedKey = identityKeys(candidate).some((key) => existingKeys.has(key));
  if (!sharedKey) return "new_record";
  return existing.contentHash === candidate.contentHash ? "duplicate" : "new_version";
}

export function canReplaceStoredVersion(existing: CanonicalContentRecord, candidate: CanonicalContentRecord): boolean {
  return existing.providerId === candidate.providerId
    && existing.providerRecordId === candidate.providerRecordId
    && compareRecords(existing, candidate) === "new_version";
}
