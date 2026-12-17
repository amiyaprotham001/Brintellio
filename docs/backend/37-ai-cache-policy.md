# AI Cache Policy

**Status:** EXACT PRIVATE RESPONSE CACHE IMPLEMENTED; OTHER CACHE/RAG MODES DISABLED

Only tasks explicitly marked `exact` in `ai-tasks.ts` can use response caching. Research synthesis, claim verification, explanations and assistant replies bypass the cache. Cache keys include exact validated input plus actor, workspace, permission version, prompt version, source-version set, task, model/provider/version, key mode and registry version. Any change to those values misses the prior entry. Caches never cross users, workspaces, permission versions, platform/BYOK modes or model versions.

The current cache is a bounded, short-lived in-process LRU. Cached outputs are cloned and revalidated against their task schema on hit. A hit records null provider token counts, no provider invocation and zero provider inference cost. This cache is not durable or distributed. Permission is rechecked before lookup. Source authorization must still be performed by the feature before it constructs the input; source IDs alone do not authorize access.

Provider prompt caching is distinct from response caching and disabled until exact model/API behavior, price, token usage fields, retention and invalidation are verified from official documentation and sandbox requests. Semantic caching is not implemented. RAG, embeddings, document summaries/chunk retrieval and batching require authorized/versioned source retrieval, deletion propagation, rights/retention approval and quality/cost benchmarks first. Never cache private output across users or use a cached research/verification answer as current evidence.
