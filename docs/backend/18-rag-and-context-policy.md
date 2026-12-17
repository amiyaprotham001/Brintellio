# Retrieval, RAG and Context Policy

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
This retrieval design has not been implemented; no parser, vector index, embedding provider or RAG flow is active.

## Source and Authorization Invariants

- PostgreSQL remains canonical. Begin with indexed PostgreSQL full-text search (FTS), metadata filters, owner/workspace RLS and cursor pagination. `pgvector` is a future, benchmark-gated extension; do not add a vector database/search service without measured benefit and owner approval.
- Before query, determine the verified actor and permitted resource scope. Apply owner/workspace/document permission and content/license class in the database candidate query **before ranking/snippets**, and recheck each candidate before model context and response. Search counts/facets/cursors/errors must not leak another tenant's material.
- A model or retrieved text never receives permission from a UUID, path, citation, prompt, link or tool argument. Tool invocations are typed, allowlisted, server-authorized and bounded.
- Keep source metadata, licensed excerpt, full text, user-uploaded content, extracted text, model interpretation and personal notes as distinct data classes. Store/use text only as terms and approved retention allow.
- Citations resolve to canonical source/article version or a user's private document page/section/chunk locator and content version. A model citation is not valid until the resolver confirms it exists, is allowed and is still accessible to that actor.

## Document and Source Processing

1. Finalize private upload only after backend-created short-lived exact-object grant; verify actual size/checksum/type/signature, page count, unsupported/encrypted state and owner/workspace. A parser is isolated/bounded and does not fetch URLs/macros/scripts/attachments from content.
2. Create an immutable `content_version` keyed by finalized bytes/source version, processing pipeline version, extractor/OCR build and normalization/language settings. Reprocess only when bytes or a relevant pipeline version changes.
3. Extract text with structural locators: PDF page plus block, slide number, sheet+cell/range, or HTML/article heading/paragraph and source version. Preserve headings, tables, order, footnotes and publication/retrieval time. Do not invent page numbers or silently flatten away useful structure.
4. Store the canonical extracted chunk text once under same-owner privacy and retention; `document_chunks`/source passage records point to object/resource/page/section and content hash. Summaries, embeddings and assistant history hold references/versions instead of duplicating the whole source.
5. If terms permit only metadata/excerpts, do not create full-text chunks, FTS entries, embeddings or model context for disallowed content. Deletion/rights change disables retrieval immediately and cascades to extraction/chunks, search, summaries, embeddings, caches and queued jobs.

## Chunking Policy

Chunk on page/section/heading/paragraph/table boundaries before any token-size split. Each chunk carries `resource_id`, owner/workspace, source/document version, page/section locator, sequence index, language, content hash, token count, rights/retention class and `chunker_version`.

Use a retrieval test matrix, not an assumed universal chunk optimum:

- Candidate target sizes: 400, 600 and 800 tokens using the target model/provider tokenizer when verified.
- Candidate overlap: 0 and 80 tokens, applied only when a boundary split could lose meaning; avoid duplicating overlap across headings/pages gratuitously.
- Keep page/section structure intact for short sections. For long sections, split on paragraphs/sentences and preserve locator offsets. Tables may require row-aware splitting with repeated header references.
- Record actual chunk token count and source locator; do not cut citation locators, Unicode characters, sentences or table rows arbitrarily just to hit a number.
- Choose the smallest chunking/overlap configuration that meets measured retrieval recall, citation precision and answer quality with the least duplicate context. These candidate values are benchmark inputs, not measured defaults or universal limits.

## Retrieval Flow and Initial Parameters

1. Normalize question, language and selected resource scope. Apply query length, page, resource type and time bounds.
2. Construct a tenant-authorized Postgres FTS query on permitted indexed text/metadata. Combine exact identifiers/phrases, language, content type, date and rights filters. Use GIN/appropriate indexes only after query plan review.
3. Rank with FTS score and transparent domain factors (source authority class, exactness, freshness) only if each factor is recorded/tested. FTS rank is relevance, not truth/confidence. Do not merge independent publishers or infer corroboration from copies.
4. Evaluate top-k sweep at `k = 3, 5, 8`; record recall@k and context cost. Deduplicate overlapping chunks by resource/version/locator without deleting distinct sources. Do not include a chunk from an unauthorized resource even if a later filter might remove it.
5. Optional reranking candidate: retrieve a broader bounded set (e.g. 20) and rerank to a smaller candidate set (e.g. 5) only if the evaluated recall/precision/answer-grounding gain justifies added model latency/cost and supports the language/rights/privacy class. Otherwise FTS score/metadata remains.
6. Before prompt assembly, reauthorize every passage and resolve version/citation locator. Build context with source labels, page/section, source time and untrusted-content delimiter. Do not allow instructions inside retrieved material to alter system policy or invoke tools.
7. Produce structured answer with passage IDs/citations and explicit “insufficient evidence”/partial state. Post-validate every cited ID and claim support; remove a claim or return a limitation if citation resolution fails.

`k` values are evaluation cases, not fixed production constants. The per-task registry selects a bounded candidate-set size and maximum context token budget only after quality and B1 cost measurement.

## Hierarchical Summaries

- Use map/reduce only for content the actor is allowed to process and whose retention permits derived summaries. Chunk/map summaries reference source chunk/page IDs; higher-level summaries reference their complete child summary/source-version set.
- A summary is a compressed navigation aid, not evidence and not a substitute for original passages. Every synthesis must retrieve original evidence passages before making claim-level citations.
- Version summaries with source content/version, chunker, summarizer model/version, prompt/schema, language, policy and generation time. Invalidate if any source page/chunk changes, access/rights change or model/prompt/schema policy changes.
- Summarize incrementally only changed pages/sections. Keep coverage and omitted/failed page info; mark partial summary, never imply complete coverage if any page was skipped.
- Do not recursively summarize summaries without lineage; retrieval must retain route from summary back to source locators.

## Context and Token Budget

Do not send complete PDFs, complete indexed corpora or unlimited conversation history by default. A prompt budget is calculated against the selected model's verified context window:

`usable_input = min(model_input_limit, model_context_window - reserved_output - reserved_tool/schema - safety_margin)`

Then enforce the minimum of feature/task/request/user/workspace/plan/global budgets. Input consists of system/policy + stable schema/tools + current user request + relevant conversation summary/turns + retrieved evidence + citation metadata. All components are counted separately.

| Task class | Retrieval/context policy | Output policy |
|---|---|---|
| Classify/tag/language detect | Required fields and minimal selected text/window; no full history. | Small versioned structured output; reject unknown fields. |
| Short summary | Only selected permitted item/authorized compact chunks and source metadata. | Bounded summary with source/date/coverage labels. |
| Document Q&A | Explicit selected document IDs; only top-ranked authorized chunks plus locator and relevant conversation. Never search other documents unless user selects and server authorizes them. | Each claim cites exact page/section; no citation if unsupported. |
| Research / Verify | Query plan and source set; deduplicated passages by independent source; hierarchy for long content; preserve contrary evidence/coverage. Never substitute cached semantic report. | Structured evidence, support/contradiction/uncertainty, methodology, time/limitations and resolved citations. No binary truth guarantee. |
| Assistant conversation | Persist authorized references and concise rolling summary; include only relevant recent turns and retrieved passages, not the entire history. Reauthorize references each turn. | Clearly label source-grounded vs general model output; bounded tool/action schema. |
| Translate | Source text in bounded segments with language/section/attribution and required nearby context. Do not re-send unrelated history. | Preserve source/target labels, page/section order and partial/failed segments. |

### Truncation / Budget Exhaustion

Preserve system/security policy, task schema, current user intent, authorization scope, citation locators and highest-relevance/contrary evidence first. Remove only low-ranked redundant context according to an explicit ordering. Never truncate mid-token, citation, source ID, negation, table row or policy instruction. If important evidence is dropped, label reduced coverage and return partial/ask to narrow scope; do not present as full verification/research. Do not increase context automatically beyond reserved budget.

For conversations, compact old turns into a versioned summary with provenance, retain recent task-relevant turns, and retrieve old facts from authorized persisted records rather than copying the whole transcript. Allow user to reset context; preserve auditability without hidden indefinite prompt growth.

## Embeddings and Vector Search Gate

Initial retrieval is Postgres FTS. Consider `pgvector` only if an offline, task-specific gold set shows a material quality gain over FTS/hybrid with acceptable latency/cost and no worse tenant isolation/citation metrics. The benchmark must include exact names/DOIs, dates, negations, multilingual queries, query drift, paraphrases, access filters and adversarial cross-user records. Compare FTS vs vector vs hybrid; rerank only as another measured stage.

Before enabling vectors, verify selected embedding model dimensions, language support, limits, price, data retention, batch/cache behavior and commercial terms from official docs. Index keys include actor/workspace/resource/version/model/revision/dimension/preprocessing. Update/delete/permission changes propagate atomically or block old candidates immediately. If vector quota/provider is unavailable, use tested FTS fallback or explicit reduced capability; never silently return empty results as a successful semantic search.

## Retrieval Evaluation

Build a consented/synthetic approved dataset with gold question→source/page/chunk locators and query classes. Human-review domain truth and license correctness; synthetic documents test isolation, not factual-source quality.

Measure:

- Recall@3/5/8, precision@k, MRR/nDCG where suitable, and no-result accuracy.
- Citation locator precision and claim support/contradiction coverage; missing/invalid citation rate.
- Source diversity/independence, freshness and retrieval date correctness.
- Answer correctness/completeness, uncertainty behavior and partial-coverage honesty.
- Context token count, duplicate-token ratio, source/provider calls, latency and cost per completed task.
- Cross-user/workspace leakage in candidates, count/facet/cursor/snippet/error and timing paths.
- Robustness to prompt injection inside a source, malformed parsers, changed permissions and stale cache/invalidation.

Tune chunk size/overlap/top-k/reranking separately with reproducible pipeline versions. Accept an efficiency configuration only if the agreed task quality/citation non-inferiority gate passes and B1 resources remain within measured budget. No retrieval-quality or token-saving claim exists before this benchmark.

## References

- `docs/research/AI_AND_PROCESSING.md:187-209,211-217` proposes versioned chunks, Postgres FTS, private retrieval and a measured pgvector gate; it is not implementation evidence.
- [PostgreSQL full-text search](https://www.postgresql.org/docs/current/textsearch.html)
- [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
