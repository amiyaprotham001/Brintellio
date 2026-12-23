# Document Processing

## Asynchronous Flow

1. An authenticated owner requests an upload grant for an owned workspace.
2. The backend reserves quota, creates pending metadata, and returns the 60-second scoped upload capability.
3. The bounded upload endpoint validates length, MIME declaration, safe key, and signature before writing to the private bucket.
4. The owner finalizes the upload. A metadata head check and database transaction move the asset to `queued` and insert a deduplicated processing job.
5. A document worker claims jobs using `claim_document_processing_job`; it verifies owner/workspace/asset identity, downloads with a byte limit, rechecks signature, and scans for malware.
6. An injected extractor handles the detected type. PDF OCR is called only when extracted text is below the minimum threshold. Missing OCR for a low-text PDF fails closed.
7. Pages are bounded to 200 and extracted text to one million characters. Sections are chunked to bounded lengths with overlap and page metadata. Embeddings are optional and require an injected provider.
8. Results and status are committed atomically by the processing repository. The asset becomes downloadable only after a successful commit.

Heavy parsing, OCR, and embeddings do not run in the B1 HTTP process. HTTP endpoints only authorize, transfer bounded uploads, check metadata, and enqueue durable jobs.

## Efficiency and Isolation

The processor hashes validated bytes with SHA-256. Extraction cache lookup includes owner, workspace, content hash, processing version, scanner version, extractor version, optional OCR version, and embedding provider/model/version. Cache results are never reused across unrelated owners. A repeated asset can reuse extraction output; changed processing/provider versions naturally invalidate it. Concurrency is controlled by the durable job claimant and bounded worker deployment, not by an unbounded request fan-out.

## Failure States

Infected files and signature-mismatched content become `quarantined`. Missing scanner configuration and known deterministic format/limit failures are terminal `failed` states, not quarantine claims. Scanner outages and other retryable provider/storage/database errors return the asset to `queued` and the job to `retryable` with bounded exponential delay; the existing maximum-attempt budget ends in a terminal failure. Graceful worker shutdown aborts active work into this retry path, and a claim acquired during shutdown is released without consuming an attempt. Provider exception text and extracted private text are not written to logs or public API errors.

## Provider Configuration

`DocumentExtractor`, `DocumentOcr`, `MalwareScanner`, and `DocumentEmbedder` are dependency-injected interfaces. No parser, OCR engine, scanner, embedding model, or search index is selected by this change. Production workers must supply reviewed implementations, bounded timeouts/concurrency, and private result persistence before document processing is enabled.
