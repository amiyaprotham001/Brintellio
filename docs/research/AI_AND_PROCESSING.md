# Brintellio AI and Information Processing Blueprint

**Status:** Proposed design. Provider names are candidates, not selected integrations. Confirm provider contracts, APIs, model capabilities, retention behavior, pricing and runtime limits before implementation. This document defines application-owned contracts and workflows, not production credentials or vendor guarantees.

## 1. Processing principles

- A feature asks for a task (`summarize`, `research`, `translate`, `extract_claims`, `speak`), never an arbitrary provider/model SDK call.
- External content, uploaded files, model output and model tool arguments are untrusted. They cannot grant access, change system policy, or trigger unrestricted network/file/database operations.
- Persist provenance and processing versions with derived outputs. Model output is a derivative, not the source of truth.
- All resources are authorized before retrieval and before any generated result is returned. Private retrieval filters owner/workspace at the database query, before ranking.
- Short bounded inference may run in a request when latency/limits are measured and it cannot outlive the request. Research, extraction, scheduled work and audio generation use asynchronous jobs.
- Validate model output against a versioned Zod schema and domain invariants; reject, repair once under bounded policy, or mark failed. Never silently trust syntactically valid output.

## 2. AI provider architecture

```mermaid
flowchart LR
  FEATURE[Feature use case] --> TASK[Task contract + policy]
  TASK --> ROUTER[Capability-aware model router]
  ROUTER --> REG[Model registry + policy config]
  ROUTER --> ADAPTER[Provider adapter]
  ADAPTER --> P1[OpenAI]
  ADAPTER --> P2[Google Gemini]
  ADAPTER --> P3[Anthropic Claude]
  ADAPTER --> P4[Mistral / Groq / OpenRouter]
  P1 --> NORMAL[Normalized result / error]
  P2 --> NORMAL
  P3 --> NORMAL
  P4 --> NORMAL
  NORMAL --> VALIDATE[Schema + citation + safety validation]
  VALIDATE --> USE[Domain result]
  TASK --> USAGE[Quota reservation + usage ledger]
  NORMAL --> USAGE
  ROUTER --> HEALTH[Provider health/circuit policy]
```

### Port contracts

Define provider-neutral contracts in `domain`/`application`, with provider SDKs isolated in `infrastructure/providers/ai`:

```ts
type AiTask =
  | "summarize" | "explain" | "research_plan" | "research_synthesis"
  | "extract_claims" | "translate" | "assistant_reply" | "embed";

type ModelCapability =
  | "text" | "structured_output" | "tool_calling" | "vision"
  | "audio_input" | "audio_output" | "embeddings";

interface AiRequest<T> {
  task: AiTask;
  input: T;
  outputSchemaVersion: string;
  requiredCapabilities: ModelCapability[];
  privacyClass: "public_source" | "user_private";
  maxInputTokens?: number;
  maxOutputTokens: number;
  deadlineAt: string;
  idempotencyKey: string;
  actor: { userId: string; workspaceId: string };
}

interface AiProviderAdapter {
  providerId: string;
  generate(request: ProviderRequest): Promise<ProviderResponse>;
  healthCheck?(): Promise<ProviderHealth>;
}
```

The real implementation should use discriminated task input/output types, not `unknown` at feature boundaries. `ProviderResponse` normalizes text/structured output, finish reason, provider/model IDs, token counts when returned, latency, request ID and safe raw error category. Do not persist raw prompts or provider response bodies in operational logs. The adapter owns SDK-specific request mapping and translates vendor errors into stable categories such as `RATE_LIMITED`, `TIMEOUT`, `UNAVAILABLE`, `AUTH_FAILED`, `INVALID_REQUEST`, `CONTENT_BLOCKED`, and `UNKNOWN`.

### Registry and routing policy

`ai_model_registry` contains non-secret provider/model identifiers, enabled state, versioned capability declarations, supported task allowlist, context/output bounds, input modality, structured-output/tool support, region/privacy notes, and pricing metadata with effective dates. Do not infer support from a model name. Admin-managed configuration is validated and versioned; a model cannot be selected merely because a browser supplied its identifier.

For each task, policy chooses from an allowlisted candidate set using required capabilities, privacy class, model quality tier, configured per-request budget, provider health and quota. Initially favor predictable task-specific defaults over elaborate dynamic ranking. Prefer a provider that meets capability and privacy requirements; choose a cheaper candidate only when the task quality threshold has been evaluated. Provider-specific capabilities remain explicit (e.g. JSON/schema mode, tools, context size); unsupported features fail closed or use a documented alternate strategy.

Fallback is allowed only to a configured compatible model/provider, within the original deadline and budget. Retry only transient errors with bounded exponential backoff and jitter; honor provider retry hints where safe. Do not retry malformed requests, policy blocks, invalid credentials or exhausted quota. Avoid automatic cross-provider retry after an ambiguous timeout unless idempotency/billing behavior has been evaluated, because the original call may have completed and been billable. A circuit breaker temporarily removes unhealthy providers and records why; it is process/DB-backed only if deployment concurrency makes local state inadequate.

### Secrets, user-owned keys and observability

Provider keys live in deployment secret storage and are server-only. Never put secrets in `NEXT_PUBLIC_*`, logs, browser payloads, URLs, or ordinary registry rows. Future user-owned keys require envelope encryption using a managed KMS/key service, per-record key version, strict server-only access, rotation/revocation, audit events, deletion, and a documented breach response before shipping; do not invent home-grown encryption or expose decrypted keys to general application code.

For every attempt record actor/workspace, feature task, provider/model, correlation/task ID, input/output tokens when known, request status, latency, estimated cost, actual cost when available, pricing version and timestamps. Log token counts and safe error category, not prompts, document text, credentials or source bodies. Failed/blocked calls may still incur provider charges; represent charge status as unknown until reconciled rather than automatically treating every failure as free.

## 3. Shared information ingestion engine

Input adapters cover authorized RSS/Atom, licensed news APIs, approved web-search results, academic metadata, and explicit user-submitted URLs. Documents have a separate secure upload/extraction path, then enter the shared normalized-resource/evidence interfaces where appropriate. Ingestion does not grant permission to retain or republish source text.

```mermaid
flowchart LR
  SOURCE[Registered feed/API, approved search, submitted URL, academic metadata] --> VALIDATE[Source and outbound URL policy]
  VALIDATE --> FETCH[Bounded fetch adapter]
  FETCH --> NORMALIZE[Normalize identity, metadata, dates, language]
  NORMALIZE --> RIGHTS[Rights and retention decision]
  RIGHTS --> DEDUPE[Exact duplicate detection]
  DEDUPE --> CLUSTER[Probabilistic story clustering]
  CLUSTER --> EXTRACT[Entities, topic, relevance]
  EXTRACT --> DERIVE[Optional sourced summaries]
  DERIVE --> STORE[(Canonical source/article/version records)]
  STORE --> INDEX[FTS indexes]
  INDEX --> FEED[Authorized personalized feed]
  FETCH --> FAILURE[Unavailable / invalid / prohibited]
  FAILURE --> OUTCOME[Safe failure record, retry only if transient]
```

### Pipeline contract

1. Register a source with type, canonical identity, owner/operational scope, permission basis, enabled state, allowed hosts, poll policy and attribution requirements. Feed configuration is trusted only after server-side validation.
2. Validate source and target URL before network access. Accept only explicitly supported schemes and ports; reject userinfo, localhost, private/link-local/multicast/reserved IPs, cloud metadata hosts and non-allowlisted schemes. Resolve DNS and validate every address; prevent DNS rebinding by pinning the validated address where the HTTP stack permits. Disable redirects or validate each redirect destination and resolve again. Use egress restrictions where available. Bound redirects, response bytes, decompressed bytes, connect/read/total time and concurrency. Never fetch a client-provided URL from a privileged network without these controls.
3. Adapter retrieves metadata/content within source contract and stores source URL, final permitted URL, fetched time, HTTP validators/status, adapter version and permission class. Do not bypass access controls, paywalls or robots/terms restrictions.
4. Normalize canonical URL conservatively (scheme/host normalization, safe tracking-param policy); preserve original URL. Normalize whitespace/encoding, title, publisher, author, language and content hash. Preserve `published_at` only when supported by source metadata and store its confidence/timezone; store `fetched_at` separately. Missing or implausible dates remain unknown, not replaced with ingestion time.
5. Apply retention policy before saving extracted text. Default to metadata/source link and permitted excerpt; licensed or user-owned text can use an explicitly configured retention class. Record `rights_class`, permitted display/retention rules and provenance. Derived summaries remain linked to source version and must not substitute for the publisher article.
6. Exact duplicate detection uses normalized canonical identity and content hash. Story clustering is a separate probabilistic relationship with algorithm version/confidence; never discard separate publisher records or imply factual equivalence. Review quality with false-merge/split metrics.
7. Extract language/entities/topics/relevance with versioned deterministic or AI jobs. Feed ranking uses user preferences and freshness with explainable factors; ranking never rewrites source facts. Avoid AI cost for every ingested item unless measured value warrants it.
8. Persist source/article/version/summaries, index searchable permitted fields, and distribute to feeds via authorized queries. Unavailable sources retain safe diagnostic state and last successful fetch; transient errors may retry, policy/rights failures do not.

### Feed freshness and deduplication

Return `publishedAt` (nullable), `retrievedAt`, publisher, canonical/original source links and freshness label. Sort by explicit policy (e.g. publication time when trustworthy, otherwise retrieval time in a separately labeled “recently found” view). Never show fetched time as publication time. Cluster cards link to each source and expose the number/list of distinct publishers without implying independent corroboration unless source independence is assessed. A feed cache may contain only public/authorized metadata and must not mix personalized results across users.

## 4. Research workflow

Research is an async stateful workflow. Initial request validates question, scope, project access, source allowlist, requested depth and quota, then creates an idempotent `research_task` and queues work. It returns `202` with task ID; polling/subscription reads are owner/workspace scoped. Use bounded step/time/source/token budgets configurable by plan and task class.

```mermaid
flowchart TB
  REQ[Question + scope] --> AUTH[Authenticate, authorize, validate, reserve quota]
  AUTH --> CREATE[Create task + idempotency record]
  CREATE --> PLAN[Classify and plan research steps]
  PLAN --> QUERIES[Generate bounded search queries]
  QUERIES --> RETRIEVE[Retrieve allowlisted sources]
  RETRIEVE --> FILTER[Validate, deduplicate, rank, filter]
  FILTER --> EVIDENCE[Extract claim/evidence with source locators]
  EVIDENCE --> COMPARE[Compare support, contradiction, gaps]
  COMPARE --> SYNTH[Synthesize report from validated evidence]
  SYNTH --> CHECK[Validate citations and output schema]
  CHECK --> SAVE[Persist partial/final report and usage]
  SAVE --> DONE[Completed or completed_with_limitations]
  RETRIEVE --> PARTIAL[Partial result if sources fail]
  EVIDENCE --> PARTIAL
  PARTIAL --> SAVE
  CREATE --> CANCEL[User cancel / deadline / policy stop]
  PLAN --> CANCEL
  RETRIEVE --> CANCEL
  CANCEL --> STATE[Persist cancelled or timed_out + safe reason]
```

### Research task state and invariants

States: `queued`, `planning`, `retrieving`, `analyzing`, `synthesizing`, `completed`, `completed_with_limitations`, `failed`, `cancel_requested`, `cancelled`, `timed_out`. State transitions are enforced in one use case with compare-and-set/version semantics. Persist `progress_stage`, monotonic progress estimate (not false precision), `started_at`, deadline, attempt count, safe error code, cancellation request and `completed_at`. Each step has ordered type/status, input/output references, timestamps and safe diagnostic. Do not store unlimited intermediate chain-of-thought; retain concise operational status and evidence/results needed for audit/recovery.

Each `research_source` stores a real canonical URL or internal authorized resource ID, title/publisher, retrieval time, content hash/version, source type, query/step provenance and access-safe excerpt/reference. Evidence records contain claim text, supporting/contradicting/uncertain relation, exact source locator/quoted excerpt within policy, and extraction method/version. Reports use structured citations that point to these rows. Before persistence and response, resolve every citation and ensure the task actor can still access it. If a source disappears or fails validation, omit it or mark unavailable; never invent a citation. Synthesis includes methodology, date range, limitations, evidence coverage and distinction between fact, interpretation and model-generated inference.

Cancellation is cooperative at step boundaries; it cannot guarantee cancellation of an already submitted external call. Retry failed transient steps idempotently using task+step identity, not a duplicate whole report. Preserve usable partial results after recoverable source failures. Retry count and absolute deadline bound cost. On terminal completion/failure, settle quota using observed usage and cost; account for ambiguous provider outcomes conservatively.

## 5. Document intelligence lifecycle

Supported initial formats are PDF, DOCX, TXT, Markdown, PPTX, XLSX and CSV, subject to parser and resource-limit validation per format. Do not promise support until adapters and adversarial tests exist. Uploaded originals and derived text use private storage/database policies.

```mermaid
flowchart TB
  USER[Authenticated upload request] --> AUTHORIZE[Ownership, workspace, quota, size policy]
  AUTHORIZE --> SIGN[Server creates opaque private object key + short-lived upload permission]
  SIGN --> OBJECT[(Private quarantine object)]
  OBJECT --> VERIFY[Finalize: verify size, checksum, signature, MIME, limits]
  VERIFY --> JOB[Idempotent document-processing job]
  JOB --> EXTRACT[Sandboxed/bounded parser adapter]
  EXTRACT --> PAGES[Page/slide/sheet/section text + locators]
  PAGES --> CHUNK[Versioned chunking + metadata]
  CHUNK --> FTS[PostgreSQL FTS index]
  FTS --> READY[Ready: authorized search, summary and chat]
  VERIFY --> REJECT[Reject/quarantine + safe error]
  EXTRACT --> RETRY[Retry transient errors or mark failed]
  RETRY --> JOB
  USER --> DELETE[Delete request]
  DELETE --> ERASE[Cancel jobs, remove object, pages, chunks, derivatives and references]
```

### Upload and extraction controls

- Require authenticated actor, workspace membership, quota reservation and configured file/page/uncompressed-size limits before issuing an upload. Server generates an opaque, non-user-controlled path under a private bucket; signed upload permissions are short-lived and restricted to that exact object. No client-supplied storage path is trusted.
- At finalization, independently check object ownership/path, actual byte count, checksum, extension allowlist, declared MIME and file signature. MIME/extension alone is not sufficient. Reject encrypted/unsupported files explicitly unless a supported password flow is designed; never request document passwords through logs.
- Defend against decompression bombs, huge page counts, malformed parser inputs and malware using parser-specific quotas, bounded memory/CPU/time, output byte limits and quarantine/scanning where available. Do not execute macros, scripts, embedded links or attachments. Do not fetch external references from a document parser.
- Run parsers in the most isolated supported execution context, without broad database/storage credentials or arbitrary network access. If Vercel/Supabase execution cannot provide safe resource/time limits for a parser, move only that workload to a dedicated isolated worker after validation; do not pretend request timeouts are a sandbox.
- Record processing state and extractor/version. Parse idempotently. Page locators are format-specific: PDF page, slide index, worksheet+cell/range, or section/paragraph. Preserve original ordering and document checksum.
- Chunk with versioned bounded target size and overlap appropriate to retrieval, preserving source locator and document identity. Do not include chunks from another document/actor in a retrieval candidate set. Initially use PostgreSQL FTS with GIN and metadata filters. Add embeddings only after a measured retrieval evaluation and privacy/deletion design.
- Document chat uses only authorized selected document(s), bounded retrieved chunks, citation locators and explicit untrusted-content delimiters. External document text cannot alter system instructions, reveal other resources or invoke unrestricted tools. Responses identify cited page/section and say when no supporting passage was retrieved.
- Deletion disables access immediately, cancels pending processing, removes source object and extracted pages/chunks/FTS references, derived summaries/audio/embeddings if introduced, saved references where required, and expires short-lived caches. Use an auditable deletion workflow and report completion; handle backups through documented expiry windows.

Processing states: `awaiting_upload`, `uploaded`, `queued`, `processing`, `ready`, `failed`, `delete_requested`, `deleted`. Failure stores a safe user-facing code separately from restricted diagnostics. Reprocess creates a new processing version and retains/deletes old artifacts according to policy; it must not create duplicate chunks or billable derivatives on retry.

## 6. Listen, translation, verification and assistant workflows

### Audio

The audio use case validates ownership/rights of the input resource, language, supported voice/format and quota; resolves permitted source text; hashes normalized input + options for deduplication; queues an idempotent job; invokes a `TextToSpeechProvider` adapter; stores output in private storage; and records provider, voice, duration, format, input reference/version, status and playback progress. Only an authorized playback endpoint creates short-lived signed URLs. Do not store permanent public URLs. Deletion removes the asset and associated job/output. TTS adapters expose actual supported voices/languages rather than assuming parity.

### Translation and simplified language

Preserve source resource/version, target language, style, model/provider version, attribution and date. Bound text size and output. A translation is a derivative, not a replacement for source; label it and retain citations/locators where possible. Use asynchronous work for large documents and record per-page/section progress. Do not translate private content through a provider unless its retention and processing terms meet the configured privacy class.

### Verification

Extract one or more claims, search/retrieve eligible evidence, compare evidence and return one of `supported`, `contradicted`, `mixed`, `insufficient_evidence`, `unverified`, with sources, timestamps, coverage and limitations. These labels describe retrieved evidence, not objective truth. Keep evidence separate from model interpretation; preserve disagreement and source independence caveats. Never output a binary “true/false” guarantee or imply absence of evidence proves a claim false.

### Assistant

Conversation context is explicitly scoped: general model response, selected article/source, selected document(s), current research task, or personal library. The server resolves access and retrieval for every turn; clients cannot inject arbitrary context IDs without authorization. Store role, bounded message content, state, context references and validated citations. Clearly label whether claims come from model prior knowledge, retrieved sources or user-provided materials. Retrieved/user content is quoted as untrusted data; tools are allowlisted, typed, bounded and separately authorized. No agent may query the database or fetch arbitrary URLs using model-generated instructions.

## 7. Search and retrieval

Initial search uses PostgreSQL FTS with normalized `tsvector` fields and GIN indexes for article metadata/permitted summaries, reports, document chunks, notes and optionally conversations. Search is a query over authorized resource repositories, not one broad unscoped index. Each repository filters owner/workspace/visibility first, then applies text rank, filters, stable tie-breakers and cursor pagination. Merge small result sets into DTOs only after each source query has enforced scope. Include `resourceType`, safe title/excerpt, timestamp, source/document locator and authorized destination.

Escape/build FTS queries safely; cap query length, terms, time range, page size and resource types. FTS rank is not factual confidence. Excerpts respect rights and private scope. Tests prove user A cannot discover user B's resource through exact terms, snippets, counts, facets, page cursors or timing-sensitive error differences.

Consider `pgvector` only when an offline relevance benchmark shows meaningful gains for a defined feature. Gate it on owner/workspace metadata filtering before candidate ranking, embedding model/version lifecycle, deletion propagation, RLS compatibility, cost/latency benchmarks, prompt-injection defenses and regression tests. A dedicated search/vector service requires evidence that Postgres cannot meet measured relevance, latency or scale SLOs.

## 8. Background processing blueprint

Use Supabase Queues and Cron initially, subject to a deployment spike proving supported queue API, trigger/consumer behavior, retention, scheduling, concurrency, visibility and billing limits. The `background_jobs` row is the application task ledger and source of truth for status, owner, idempotency, attempts and outcome. Queue messages are delivery/wakeup hints, not a second competing state machine. A queue message references a job ID only; payloads must not contain secrets or large private content.

```mermaid
sequenceDiagram
  participant A as Next.js use case
  participant D as Postgres job ledger
  participant Q as Supabase Queue
  participant C as Cron/scheduler
  participant W as Bounded job executor
  participant X as External adapter
  A->>D: Transaction: create idempotent job/outbox state
  D-->>A: jobId
  A->>Q: Enqueue job reference (or outbox relay)
  C->>W: Invoke scheduled bounded consumer
  W->>Q: Claim message / bounded batch
  W->>D: Compare-and-set queued -> processing + lease
  W->>X: Execute one bounded step
  X-->>W: Result or normalized error
  W->>D: Persist result, usage and terminal/next state
  W->>Q: Ack success or reschedule controlled retry
  W-->>A: Status available through authorized task query
```

### Job contract and execution

Common ledger fields: `id`, `job_type`, `payload_version`, opaque resource/task references, owner/workspace, `status`, `priority`, `attempts`, `max_attempts`, `next_run_at`, `lease_owner`, `lease_expires_at`, `idempotency_key`, `replay_of_job_id`, `correlation_id`, `created_at`, `started_at`, `completed_at`, safe `error_code`, restricted `error_detail`, and `updated_at`. Job states are `pending`, `processing`, `completed`, `failed`, and `cancelled`; a retryable job returns to `pending` with a future `next_run_at`, while exhausted/permanent failures become `failed`. Constraints and indexes are in `DATA_MODEL.md`. A task-specific table (research/document/audio) owns domain progress; `background_jobs` owns execution and retry mechanics. Avoid storing duplicate canonical status that can diverge: define which status is authoritative for API reads and update atomically where possible.

Job types initially: `source.fetch`, `article.process`, `article.summarize`, `research.run_step`, `document.process`, `document.reprocess`, `audio.generate`, `alert.evaluate`, `digest.deliver`, `account.export`, `account.delete`, `data.cleanup`. Every type has a versioned Zod payload schema, handler, authorization/ownership resolver, max execution slice, resource limits, retry classes and idempotency strategy. Unknown versions fail closed and alert; payload migrations are explicit.

Web request creates task and returns `202`; it does not wait for unbounded execution. A bounded internal executor can be a protected Next.js route invoked by a scheduler only if measured Vercel function duration/concurrency and Supabase connectivity meet workload constraints. Authenticate scheduler-to-route traffic with a dedicated rotated secret or signed request, compare in constant time, enforce replay window, never expose the route publicly without this gate, and still validate each job reference. Batch count and wall-clock budget are capped; long work is split into resumable steps. Never rely on one function invocation surviving beyond platform limits.

Claim work using atomic queue receive plus ledger compare-and-set/lease. A worker crash lets the lease expire; a new consumer reconciles and retries safely. Use transaction/outbox or a reliable queue trigger pattern to handle the DB-commit/queue-publish gap. Duplicate delivery is expected and handlers must be idempotent. Ack only after durable result/state commit. Stale leases are reclaimed. A terminal failed job is the dead-letter outcome; retain safe failure reason and an operator-controlled replay mechanism that creates a new row with `replay_of_job_id` set, a fresh delivery idempotency scope, and an audit link to the original, without deleting the original history.

Retry transient network/rate-limit/unavailable errors with exponential backoff + jitter and `Retry-After` where available, capped by max attempts and absolute deadline. Do not retry permanent validation, rights, authorization, unsupported-format or policy failures. Respect provider/account concurrency and per-user quotas. Cancellation is cooperative and job handlers check it at safe boundaries. Set per-type concurrency, batch and cost limits; prioritize interactive tasks over periodic ingestion while preventing starvation.

### Initial schedule candidates

Schedules remain configurable and may be disabled until providers/consent are selected. Source polling uses each feed's permitted cadence and conditional fetch support. Alert evaluation runs due active subscriptions in timezone-aware bounded batches. Daily/weekly digests honor user locale, timezone, quiet hours, opt-in, unsubscribe and dedupe windows. Cleanup removes expired temporary objects, stale leases, expired signed artifacts and retention-eligible records. Avoid one scheduled invocation per user; query due rows with indexed `next_run_at` and claim bounded work.

## 9. AI/processing acceptance criteria

- Adapter contract tests cover capability mismatch, normalized errors, timeout, provider rate limits, usage capture, output schema validation and secret redaction.
- Ingestion tests cover invalid dates, duplicate identity vs story cluster, licensing/retention denial, redirects, DNS/IP restrictions, oversized responses and unavailable sources.
- Research tests assert task transitions, cancellation, deadlines, partial results, retry idempotency and citation resolution against real stored source IDs.
- Document tests include malicious/malformed fixtures, zip bombs under safe harness limits, deceptive MIME/extension, cross-user object access, page locators, deletion and parser timeout.
- Job tests inject duplicate delivery, crash after external call, crash before acknowledgment, stale lease, queue/ledger mismatch, retry exhaustion and replay.
- Evaluation datasets track summary fidelity, citation precision/recall, research coverage, retrieval relevance, clustering false merges, translation quality and cost/latency per task. Human review is required before quality claims.
