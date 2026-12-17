# Canonical Content Model

## Current Runtime Schema

The Zod schema and TypeScript type in `backend/src/providers/canonical.ts` are the current canonical normalization contract. Dates are nullable and retain either calendar-date precision or timezone-aware instant precision; ambiguous timestamps are rejected rather than guessed.

| Field | Meaning and preservation rule |
|---|---|
| `providerId` | Exact owner registry ID; prompt-only candidates receive no invented ID. |
| `providerRecordId` | Provider-native record ID; namespaced by `providerId` for identity. |
| `sourceUrl` | HTTP(S) URL as supplied for the original publisher/source record, if available. |
| `canonicalUrl` | Normalized HTTP(S) identity URL: fragment/tracking parameters and trailing path slash removed, query parameters sorted. Preserve `sourceUrl` separately for source linking. |
| `doi` | DOI normalized to lowercase identifier without `doi:`/resolver prefix; invalid values become null. |
| `externalId` | Additional stable source-native identifier, distinct from the record identity when applicable. |
| `title` | Required bounded source title; never use it alone for deduplication. |
| `authors` | Ordered author strings; publishers without individual authors may leave an empty array. |
| `publisher` | Publisher/provider display name or null. |
| `language` | Canonical BCP 47-style code, e.g. `bn`, `bn-BD`, `en`; Bengali labels map to `bn`. Original language is not overwritten by display translation. |
| `contentType` | One of news article, scholarly work, dataset, statistical observation, knowledge entity, document, or other. |
| `abstract` | Abstract field distinct from title/snippet/full text. |
| `snippet` | Short source excerpt; never imply it is complete article text. |
| `fullTextStatus` | `available`, `unavailable`, `link_only`, or `not_checked`; availability does not grant use rights. |
| `fullTextUrl` | Authorized source location when known; it is not itself a licence. |
| `licenseId`, `licenseUrl` | Record-level license designation and authoritative terms URL. Null/unknown does not mean open. |
| `licenseReviewStatus` | `approved`, `denied`, `pending`, or `UNVERIFIED`, for this record and requested operation. |
| `licensePermissions` | Explicit booleans for `store`, `display`, `summarize`; null/false-by-absence denies use. |
| `attribution` | Required displayed/source credit text where established; null is not approval to omit required credit. |
| `eventDate` | Date the described event occurred, not article publication or fetch time. |
| `originalPublicationDate` | Original publisher publication date. |
| `lastUpdatedDate` | Source-reported update time/version date. |
| `ingestedAt` | Time Brintellio accepted the normalized record into its ingestion flow. Not a publication or event date. |
| `retrievedAt` | Time this source representation was fetched. Each subsequent fetch has its own retrieval observation. |
| `sourceConfidence` | Nullable numeric confidence in range 0..1. No scoring algorithm is implemented; null means not evaluated. |
| `provenance` | Retrieval method (`api` or `rss`), names of source fields used, and nullable explanation for any source-confidence value. No raw secret-bearing request or private content is stored here. |
| `sourceVersion` | Provider version/update marker where available. |
| `contentHash` | SHA-256 of normalized title/authors/publisher/abstract/snippet/publication date where sufficient text exists; null when no excerpt/abstract exists. It is a comparison key, not content provenance or legal permission. |

The runtime schema does not store article full-text bytes. Full text, when individually licensed, belongs in a separately permission-gated storage/process design. Never convert a linked PDF or OA location into stored text without checking the item licence for the intended operation and retention period.

## Date Semantics

`sourceDateSchema` stores either `{ precision: "date", value: "YYYY-MM-DD" }` or `{ precision: "instant", value: ISO-8601-with-offset }`. A date-only provider field remains a date-only value; do not fabricate a time or UTC offset. Instants are normalized to UTC. Invalid calendar dates, ambiguous timestamps without a timezone, and undocumented fields are null/UNVERIFIED, not guessed.

Keep the five timelines independent:

- Event date: when the real-world event occurred.
- Original publication date: first publication of this publisher record.
- Last updated date: source-reported update/revision of the record.
- Ingestion timestamp: when Brintellio accepted it.
- Retrieval timestamp: when this particular request obtained it.

An updated older story is not a new event. GDELT `seendate` must not be mapped to `eventDate` absent source-specific evidence; it is a source observation/discovery time. If the provider cannot distinguish a date's meaning, leave the target field null and preserve source-field provenance.

## Record Identity and Versioning

`identityKeys` supports, in descending usefulness, DOI, canonical URL, provider ID + provider record ID, and exact normalized content hash. Do not use fuzzy title matching as identity. Hash comparison can identify a duplicate candidate; it must not cause destructive cross-publisher merge. Persist each original publisher/source record and its own attribution, dates, URL, rights and retrieval history. A new hash for an existing source identity is a new source version, not a new event. Event clustering is a separate many-record relation with independent evidence and review.

## Provenance and Persistence Gap

The current schema now carries source URL, provider/native ID, retrieval method, source field names, source version, fetch/ingestion timestamps, and optional confidence basis. It does not yet provide a persistence schema, confidence algorithm, per-field source timestamp, complete request/response audit, citation object, event-cluster relation, or license-decision history. Do not claim those are implemented. If they are needed, add explicit tables/records through the approved PostgreSQL migration owner; do not put raw provider responses or secrets into logs.

## Full-Text Display Contract

If full text is absent, unauthorized, or not checked, return the permitted metadata and `sourceUrl`/`canonicalUrl` for the publisher. Show a clear metadata-only/link-only label. `fullTextStatus=available` indicates availability only; callers must separately call `mayUseFullText(record, operation)` before storage, display, or summarization. Do not replace original language or dates with translated/display values.
