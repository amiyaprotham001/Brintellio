# AI, Provider And Cost Report

**Status:** AI execution, model routing, RAG and BYOK are NOT VERIFIED / DISABLED. This is intentional fail-closed behavior; no provider request or price assumption is fabricated.

## Gateway And Product Route Status

- `backend/src/ai-gateway.ts` contains bounded request, task, cache, budget reservation/settlement, provider output and citation validation primitives with unit coverage.
- `backend/src/model-registry.ts:25-26` has an empty registry. `backend/src/server.ts:29-37` does not instantiate/pass an AI gateway or BYOK service. `/api/v1/ai/tasks` therefore responds unavailable (`backend/src/ai-routes.ts:154-161`).
- There is no concrete authorized document RAG resolver wired into startup, assistant conversation/history adapter, or frontend assistant/translate/research/verify endpoint mapping. UI calls its own `/api/v1/...` contracts and does not call the generic Hono task route.
- Exact response cache primitives are bounded and include actor/workspace/source/prompt/model/version context. They are local-process cache behavior, not cross-user/shared storage, provider prompt-cache support, semantic cache or measured product savings.
- Usage budgets are required by SQL but not provisioned for a new account/workspace. No approved cost ceiling/rate card or ambiguity-reconciliation worker exists.

## BYOK

- `backend/src/byok.ts` provides AES-256-GCM encryption, owner/provider/version associated data and versioned keyring parsing.
- No production repository/keyring/validator is configured at startup. Plan catalog/feature rows are not seeded to prove Pro-only eligibility. No credential is saved or used.
- Do not accept client-supplied `plan`, `pro`, user ID, key mode entitlement or payment status. A backend entitlement lookup tied to verified Polar state must gate both registration and use.
- Key custody, rotation, deletion, provider key scope, emergency revocation, retrieval, support access and no-secret logging require explicit production secret-management controls and tests.

## Provider Registry And Licensing

Current backend registry is empty (`backend/src/providers/registry.ts:42-43`). The owner research registry has 14 sources, all date-stamped `2026-12-15`; `docs/backend/29-provider-verification.md` records official documentation/research evidence but does not constitute Brintellio legal approval or an account quota check. None is runtime-enabled.

| Provider ID | Official evidence URL recorded in repository | API/auth and published quota status | Commercial/content use and attribution | Full text / retention status | Current runtime status |
|---|---|---|---|---|---|
| `gdelt_doc_2_0` | https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/ ; https://www.gdeltproject.org/about.html | DOC 2.0 GET; auth unclear; numeric rate unknown; prior probe HTTP 429 | GDELT dataset use may be commercial with citation/link; linked article rights are not included; source attribution required | Search uses article text but output is metadata/URL; publisher rights/retention unverified | DISABLED; quota and rights unresolved |
| `bbc_rss` | https://www.bbc.co.uk/news/10628494 ; https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content-for-my-business/ | RSS XML; no key used; formal quota unknown | Business use requires permission/possible fee; public feed is not a republication license; attribution per contract | Headline/excerpt only; reuse/retention not licensed | DISABLED; written permission absent |
| `jago_news_24_rss` | https://www.jagonews24.com/rss/rss.xml | RSS; formal rate/auth unknown | Copyright notice observed; commercial reuse and attribution terms unverified | Excerpt/headline and link only; retention unverified | DISABLED; rights unverified |
| `openalex` | https://docs.openalex.org/how-to-use-the-api/api-overview ; https://help.openalex.org/api/authentication ; https://help.openalex.org/access/pricing | REST metadata; API key; previously published 10 req/s no key/30 req/s keyed; live balance unknown | OpenAlex metadata CC0; underlying paper/PDF has separate license; item attribution rights vary | Some OA full text, per-work only; retention follows rights holder | DISABLED pending owner/legal review and fresh quota verification |
| `crossref` | https://www.crossref.org/documentation/retrieve-metadata/rest-api/ ; https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/ | REST; public/polite mailto/Plus key; prior docs record 5 req/s DOI and 1 req/s query (public), higher polite/Plus pools | Most metadata reusable; some abstracts copyrighted; DOI metadata does not license publisher text | Metadata/abstract/ref only as provided; text licensing per publisher; retention not blanket verified | DISABLED pending record scope/legal review |
| `europe_pmc` | https://europepmc.org/RestfulWebService ; https://europepmc.org/downloads/openaccess | REST; auth and numeric limit not verified; paging semantics incomplete | No blanket commercial term established; OA article license is item-specific | OA subset only; most traditional copyright; per-record retention unverified | DISABLED |
| `world_bank` | https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation ; https://www.worldbank.org/ext/en/legal/terms-conditions/datasets | REST indicators; no key; numeric request quota unknown | Default CC BY 4.0 only where dataset indicates; per-dataset third-party exceptions; attribution required | Structured observations, no article text; retention varies by dataset | DISABLED until dataset-by-dataset approval |
| `who_gho` | https://www.who.int/data/gho/info/gho-odata-api ; https://www.who.int/about/policies/publishing/data-policy/terms-and-conditions | OData, unauthenticated probe; numeric quota unknown | Terms restrict commercial enterprise/product use absent approval; credit conditions apply | Structured data; terms can require destruction within seven days | INELIGIBLE for Brintellio commercial use absent written rights; disabled |
| `internet_archive` | https://archive.org/developers/index-apis.html ; https://archive.org/about/terms.php | Advanced Search/metadata; auth/rate/paging/quota unresolved | No blanket content reuse rights; rights per item/file | Full text/files may exist; item license/retention must be checked | DISABLED |
| `wikidata` | https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service ; https://www.wikidata.org/wiki/Wikidata:Licensing | SPARQL; no key; legacy rate guidance exists; API v2 migration/limits unresolved; prior probe 429 | Structured data CC0; linked works/text outside blanket CC0; attribution welcomed | Structured results only; linked-content retention unverified | DISABLED |
| `bangla_jol` | https://www.banglajol.info/index.php/index/search | No verified API/OAI-PMH contract, auth, quota or rate | Journal/article-specific; observed licenses include NC restrictions; commercial permission not established | PDFs available for some articles but access is not a reuse right; retention unknown | DISABLED; API and item rights unverified |
| `open_meteo` | https://open-meteo.com/en/docs ; https://open-meteo.com/en/terms ; https://open-meteo.com/en/pricing | Forecast API; free unauthenticated; prior published free quotas are date/account dependent | Free tier is non-commercial; paid use would require approved commercial plan; CC BY attribution | Structured weather, not content text; retention terms need current review | Free tier INELIGIBLE; paid option not purchased/approved; disabled |
| `nominatim_self_hosted` | https://nominatim.org/release-docs/latest/api/Search/ ; https://operations.osmfoundation.org/policies/nominatim/ | Public endpoint max 1 req/s with restrictive use; self-hosted needs separate capacity | Public endpoint inappropriate as commercial production dependency; ODbL attribution/share-alike review required | Geocoding only; cache/retention policy conditions apply | Public endpoint INELIGIBLE; self-host option not provisioned/approved |
| `newsapi_org` | https://newsapi.org/docs ; https://newsapi.org/pricing ; https://newsapi.org/terms | API key required; Developer plan 100/day/delayed and development-only in repository review | Paid NewsAPI does not grant publisher article rights; content republication restricted | Headlines/descriptions/URL, not full article; retention unknown | Developer plan INELIGIBLE for production; paid option not approved |

The registry also documents prompt-only candidates (Europeana, DPLA, SEC, NASA, USGS, NOAA, PubMed, PMC, Zenodo and Hugging Face datasets) in `docs/backend/29-provider-verification.md:295-475`. They are not in the owner runtime registry; no adapter or approval is implied. Each dataset/item license, commercial rights, quota, attribution, retention and current terms remain separate.

## Cost Controls Required Before Activation

- Keep registry/model defaults empty/disabled until official provider docs, product terms, current model support, account quota, commercial right, attribution, retention, security and owner budget are reviewed.
- Require server-side task/model capability checks, bounded context/output/request size, strict timeout/retry ceiling, idempotency fingerprint, atomic usage reservation and reconciliation on ambiguous outcomes.
- Define budget per user/workspace plus a hard platform ceiling and provider-rate version. Do not invent prices or free quotas. Record actual provider token/usage response and compare with a verified rate card before credit settlement.
- RAG must authorize documents before retrieving content and building context; preserve source/page attribution; validate citations against retrieved allowed evidence; do not send full documents unnecessarily.
- Cache only exact responses with private actor/workspace/version keys and bounded retention; no cross-user private cache. Provider prompt caching is enabled only when the selected API documents its capability and billing semantics.

## Status

- Central gateway foundations: **PARTIAL / NOT OPERATIONAL**.
- Verified provider/model registrations: **0**.
- Live provider calls, pricing, quota, commercial use, RAG, AI cost and user-visible usage: **NOT VERIFIED**.
- AI/BYOK activation: **BLOCKED** pending owner/provider/legal/cost/credential decisions and integration tests.
