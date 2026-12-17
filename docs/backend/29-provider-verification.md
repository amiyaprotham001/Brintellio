# Provider Verification

## Verification Scope

Owner registry: `docs/research/Brintellio_Provider_Registry.json`, version `2026-12-15`, 14 records. Narrative research: `docs/research/Brintellio_Data_Source_Report_Refined.md`; that file explicitly says its facts were not newly verified. Prompt-only names below are review targets, not additions to the owner registry. No source ID has been invented for them.

The research pass was performed on **2026-12-15** against provider-owned documentation, terms, and live endpoint probes where noted. `last_verified_at` is date precision only; time-of-day was not recorded. A live response proves only that the tested endpoint responded during that check. It is not an uptime commitment, quota guarantee, commercial-use grant, or approval to ingest content. A docs-only quota review is not a measurement of any account's live quota or remaining balance.

For each entry, facts that the official evidence did not establish are written `UNVERIFIED`. `quota_checked_at=2026-12-15` means the published quota/rate documentation was checked on that date; live account quota remains `UNVERIFIED`. Where official quota evidence could not be obtained, the field itself is `UNVERIFIED`. All providers remain disabled unless stated ineligible. `license_review_status=pending` means no Brintellio legal approval has been recorded.

## Priority Sources

### `gdelt_doc_2_0` — GDELT DOC 2.0

- `website`: https://www.gdeltproject.org/
- `documentation_url`: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/ (published 2017-06-20); terms: https://www.gdeltproject.org/about.html (page date not stated).
- `endpoint`: `https://api.gdeltproject.org/api/v2/doc/doc`.
- `authentication`: UNVERIFIED in the API documentation checked; examples make unauthenticated requests.
- `request_schema`: GET parameters include `query`, `mode`, `format`, `maxrecords`, and time range parameters; max article-list records 250 is documented.
- `response_schema`: documented examples include JSON, CSV, RSS and JSON Feed; complete stable schema UNVERIFIED.
- `pagination`: offset/cursor paging UNVERIFIED; article list is limited by maxrecords and rolling search window.
- `rate_limits`: numeric limit UNVERIFIED; the live probe returned HTTP 429.
- `free_quota`: numeric API quota UNVERIFIED.
- `commercial_use`: GDELT says its released datasets may be used commercially; that statement does not license publisher articles returned as links.
- `content_license`: GDELT dataset use is described as free with citation/link; linked article rights remain publisher-specific and UNVERIFIED.
- `attribution`: cite and link to GDELT when redistributing its data; article attribution/republishing terms are source-specific.
- `full_text_availability`: DOC can search article text; ArtList response provides article metadata/links, not article full text.
- `retention_rights`: UNVERIFIED for API responses and linked publisher material.
- `operational_status`: API returned HTTP 429; endpoint is rate-limiting the probe, not confirmed outage. Provider status page/SLA UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/terms review plus one live API request. `quota_checked_at`: 2026-12-15 (published quota not found; account quota UNVERIFIED).
- `license_review_status`: pending. `production_eligibility`: disabled.

### `bbc_rss` — BBC Bangla RSS

- `website`: https://www.bbc.com/bengali
- `documentation_url`: https://www.bbc.co.uk/news/10628494; RSS/business terms https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/ and https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content-for-my-business/.
- `endpoint`: https://feeds.bbci.co.uk/bengali/rss.xml (official feed URL from the live feed).
- `authentication`: no credentials were used; formal auth requirement UNVERIFIED.
- `request_schema`: ordinary feed GET; no query request schema documented.
- `response_schema`: live RSS 2.0 XML with title, description, link, dates, thumbnails; feed declares `ttl=15`.
- `pagination`: UNVERIFIED; feed contains a recent-item window.
- `rate_limits`: formal limit UNVERIFIED; feed `ttl` is not an API quota.
- `free_quota`: UNVERIFIED.
- `commercial_use`: BBC says business use of RSS requires permission and may have a fee; no Brintellio licence is held.
- `content_license`: BBC copyright/terms apply; public feed access is not a republication licence.
- `attribution`: BBC personal-use guidance requires prominent BBC attribution; business terms require permission. Exact licensed attribution terms UNVERIFIED without a contract.
- `full_text_availability`: feed exposes excerpts/headlines and article URLs, not complete articles.
- `retention_rights`: UNVERIFIED.
- `operational_status`: feed returned current RSS `lastBuildDate` and items on check date.
- `last_verified_at`: 2026-12-15. `verification_method`: official live-feed fetch and official feed/business terms review. `quota_checked_at`: 2026-12-15 (no formal quota found; account quota UNVERIFIED).
- `license_review_status`: pending. `production_eligibility`: disabled pending written commercial RSS permission.

### `jago_news_24_rss` — Jago News 24 RSS

- `website`: https://www.jagonews24.com/
- `documentation_url`: https://www.jagonews24.com/rss/rss.xml (official feed; separate API documentation UNVERIFIED).
- `endpoint`: https://www.jagonews24.com/rss/rss.xml.
- `authentication`: no credentials used; formal auth requirement UNVERIFIED.
- `request_schema`: ordinary feed GET.
- `response_schema`: live RSS 2.0 fields include title, description, link, publication date, category, and rights; feed declares `ttl=15`.
- `pagination`: UNVERIFIED; only the recent feed window was checked.
- `rate_limits`: UNVERIFIED; `ttl=15` is not a formal quota.
- `free_quota`: UNVERIFIED.
- `commercial_use`: UNVERIFIED.
- `content_license`: channel/items state `Copyright 2026 jagonews24.com`; no reuse licence was verified.
- `attribution`: UNVERIFIED beyond the observed copyright notice.
- `full_text_availability`: excerpt/headline and link, not complete article text.
- `retention_rights`: UNVERIFIED.
- `operational_status`: live feed returned items and `lastBuildDate` on check date.
- `last_verified_at`: 2026-12-15. `verification_method`: official feed fetch and inspection of feed rights fields. `quota_checked_at`: 2026-12-15 (formal quota UNVERIFIED).
- `license_review_status`: pending. `production_eligibility`: disabled.

### `openalex` — OpenAlex

- `website`: https://openalex.org/
- `documentation_url`: https://docs.openalex.org/how-to-use-the-api/api-overview; auth/limits https://help.openalex.org/api/authentication; pricing/data terms https://help.openalex.org/access/pricing (the latter pages were updated 2026-12-12).
- `endpoint`: `https://api.openalex.org/works` and other documented entity paths.
- `authentication`: key may be passed as `api_key` or Bearer token; free account/key used for cursor paging beyond the basic result window.
- `request_schema`: GET filter/search parameters including `filter`, `search`, and `per_page`; response is JSON.
- `response_schema`: list envelope has `meta` and `results`; individual work fields vary by record and API version.
- `pagination`: default page size 25, max 100; basic paging limited to 10,000 results; cursor paging for larger result sets requires an API key.
- `rate_limits`: published limits 10 requests/second without a key and 30 requests/second for free-key/prepaid access; higher plan limits differ.
- `free_quota`: $0.10/day without key per network; $1/day with free key, per official pricing page reviewed. Current account balance UNVERIFIED.
- `commercial_use`: OpenAlex states its data is CC0 and may be stored, displayed, redistributed, and used commercially.
- `content_license`: CC0 applies to OpenAlex metadata, not the underlying work/PDF; each article's licence must be checked independently.
- `attribution`: CC0 does not require attribution; OpenAlex welcomes citation. Underlying works may require it.
- `full_text_availability`: some works expose OA locations/PDF or TEI; record-specific. OA status is not itself a licence.
- `retention_rights`: OpenAlex metadata reuse is permitted under CC0; retention/republication of linked article files is governed by item rights and otherwise UNVERIFIED.
- `operational_status`: live `/works` query returned JSON results.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/pricing pages and live request. `quota_checked_at`: 2026-12-15 (published limits checked; live key balance UNVERIFIED).
- `license_review_status`: pending for Brintellio use and per-work content handling. `production_eligibility`: disabled.

### `crossref` — Crossref REST API

- `website`: https://www.crossref.org/
- `documentation_url`: https://www.crossref.org/documentation/retrieve-metadata/rest-api/; auth/rates https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/; TDM https://www.crossref.org/documentation/retrieve-metadata/text-and-data-mining/.
- `endpoint`: `https://api.crossref.org/works` and `/works/{doi}`.
- `authentication`: public access requires no key; polite pool uses `mailto` or `agent`; Metadata Plus uses an API key.
- `request_schema`: GET query/filter and `rows`; DOI endpoint accepts DOI path.
- `response_schema`: JSON Crossref message/envelope and provider metadata; abstracts may be absent.
- `pagination`: row-based list is documented; exact paging limits/mechanics are UNVERIFIED in pages checked.
- `rate_limits`: public DOI lookup 5 req/s, query/filter 1 req/s, concurrency 1; polite 10 and 3 req/s respectively, concurrency 3; Plus 150 req/s. Exceeding returns 429.
- `free_quota`: public and polite pools free; Plus paid. Public account quota balance UNVERIFIED.
- `commercial_use`: Crossref says almost all metadata is available for any purpose; some abstracts may be copyrighted.
- `content_license`: metadata reuse does not license publisher article/full text; article/TDM licence must be checked.
- `attribution`: UNVERIFIED as a universal requirement for metadata; respect item and publisher terms.
- `full_text_availability`: Crossref is metadata/DOI/reference source, not a full-text provider; links do not guarantee access or reuse.
- `retention_rights`: metadata retention UNVERIFIED in sources checked; full-text retention follows rights holder terms.
- `operational_status`: live `/works` JSON returned; official status page https://status.crossref.org/ reported Public REST API operational.
- `last_verified_at`: 2026-12-15. `verification_method`: official API, auth/rate/TDM docs, live request and status page. `quota_checked_at`: 2026-12-15 (published pool rates checked; current pool/account balance UNVERIFIED).
- `license_review_status`: pending. `production_eligibility`: disabled.

### `europe_pmc` — Europe PMC

- `website`: https://europepmc.org/
- `documentation_url`: https://europepmc.org/RestfulWebService; OA subset/copyright https://europepmc.org/downloads/openaccess.
- `endpoint`: `https://www.ebi.ac.uk/europepmc/webservices/rest/search` and documented article/full-text routes.
- `authentication`: UNVERIFIED in accessible official documentation checked; live search used no key.
- `request_schema`: query GET with `query`, `format=json`, `pageSize`, and `resultType` parameters.
- `response_schema`: JSON search envelope includes `hitCount`, request details, and `resultList`; record fields depend on `resultType`.
- `pagination`: response exposed `cursorMark`; official continuation syntax and maximum page size UNVERIFIED in accessible material.
- `rate_limits`: UNVERIFIED.
- `free_quota`: UNVERIFIED.
- `commercial_use`: UNVERIFIED as a blanket API/metadata term.
- `content_license`: OA subset articles remain copyrighted under record-specific licences; majority of full-text articles are under traditional copyright and outside the OA subset.
- `attribution`: record-level licence terms apply; blanket API attribution requirement UNVERIFIED.
- `full_text_availability`: OA subset only, checked per record and licence. Full-text URL/availability is not permission to reuse.
- `retention_rights`: UNVERIFIED; evaluate per-article terms.
- `operational_status`: live search returned valid JSON (test query had zero hits).
- `last_verified_at`: 2026-12-15. `verification_method`: official REST/OA docs and live search request. `quota_checked_at`: UNVERIFIED (no API-specific quota established).
- `license_review_status`: pending. `production_eligibility`: disabled.

### `world_bank` — World Bank Indicators API

- `website`: https://data.worldbank.org/
- `documentation_url`: https://datahelpdesk.worldbank.org/knowledgebase/articles/889392-about-the-indicators-api-documentation; request/paging https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures; dataset terms https://www.worldbank.org/ext/en/legal/terms-conditions/datasets.
- `endpoint`: `https://api.worldbank.org/v2/country/{country}/indicator/{indicator}`.
- `authentication`: no key required in official API documentation.
- `request_schema`: GET parameters include `format`, `date`, `page`, `per_page` (default 50), `mrv`, and `mrnev`.
- `response_schema`: JSON or XML; includes page metadata and indicator observations.
- `pagination`: `page` and `per_page` documented.
- `rate_limits`: numeric limit UNVERIFIED; terms prohibit excessive/abusive requests.
- `free_quota`: catalog data free of charge; numeric request quota UNVERIFIED.
- `commercial_use`: default CC BY 4.0 datasets allow reuse subject to attribution, but this is not universal for every indicator.
- `content_license`: check indicator/dataset metadata; third-party data may have different or non-redistributable terms.
- `attribution`: World Bank and relevant contributing provider attribution/pass-through terms required under dataset terms.
- `full_text_availability`: not applicable; structured statistical observations.
- `retention_rights`: default dataset licence governs; per-indicator exceptions apply. Retention for every record is UNVERIFIED.
- `operational_status`: live JSON indicator request returned.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/terms docs and live request. `quota_checked_at`: 2026-12-15 (numeric request quota not published in material checked).
- `license_review_status`: pending indicator-by-indicator review. `production_eligibility`: disabled.

### `wikidata` — Wikidata Query Service

- `website`: https://www.wikidata.org/
- `documentation_url`: https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service; manual https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual; data access https://www.wikidata.org/wiki/Wikidata:Data_access; licence https://www.wikidata.org/wiki/Wikidata:Licensing.
- `endpoint`: legacy `https://query.wikidata.org/sparql`; WDQS v1 to v2 migration is in progress.
- `authentication`: no API key specified; meaningful User-Agent required by service usage guidance.
- `request_schema`: SPARQL GET or POST; XML default or JSON via format/Accept header.
- `response_schema`: SPARQL result bindings; exact result columns depend on query.
- `pagination`: no general paging scheme verified; v2 pagination UNVERIFIED.
- `rate_limits`: legacy service docs list 60 seconds processing per client per 60 seconds, 30 error queries/minute, and 5 parallel queries/IP; 429 throttling. v2-specific limits UNVERIFIED.
- `free_quota`: public service; numeric v2 quota/cost UNVERIFIED.
- `commercial_use`: structured Wikidata data is CC0 and may be commercially reused.
- `content_license`: CC0 applies to structured data, not third-party linked works or all wiki text.
- `attribution`: CC0 does not require attribution; attribution is welcomed.
- `full_text_availability`: structured query results only; no article full text.
- `retention_rights`: Wikidata structured data CC0; retention rights of linked external content UNVERIFIED.
- `operational_status`: live query probe returned HTTP 429. Wikimedia global status was operational but does not give WDQS-specific status; v1/v2 migration underway.
- `last_verified_at`: 2026-12-15. `verification_method`: official manual/licence/migration docs, status page and endpoint probe. `quota_checked_at`: 2026-12-15 (legacy limits checked; current v2 quota UNVERIFIED).
- `license_review_status`: pending operational review. `production_eligibility`: disabled.

## Other Owner-Registry Sources

### `internet_archive` — Internet Archive

- `website`: https://archive.org/
- `documentation_url`: https://archive.org/developers/index-apis.html; metadata https://archive.org/developers/metadata.html; terms https://archive.org/about/terms.php.
- `endpoint`: Advanced Search `https://archive.org/advancedsearch.php`; item metadata `https://archive.org/metadata/{identifier}`.
- `authentication`: public metadata can be read; some fields and all write operations require authorization. Search auth specifics UNVERIFIED.
- `request_schema`: search query/field selection via GET; exact full schema UNVERIFIED.
- `response_schema`: per-item metadata/files; complete response contract UNVERIFIED.
- `pagination`: UNVERIFIED in documentation checked.
- `rate_limits`: numeric quota UNVERIFIED; follow current bot guidance linked from developer docs.
- `free_quota`: UNVERIFIED.
- `commercial_use`: no blanket content right verified.
- `content_license`: per-item rights/licence; check each item and file.
- `attribution`: UNVERIFIED per item.
- `full_text_availability`: item/media-dependent; files and indexed text availability do not grant reuse permission.
- `retention_rights`: UNVERIFIED; check item terms.
- `operational_status`: official docs loaded; live search and metadata probes timed out, so endpoint status UNVERIFIED (not confirmed outage).
- `last_verified_at`: 2026-12-15. `verification_method`: official developer/terms review and endpoint probes. `quota_checked_at`: UNVERIFIED.
- `license_review_status`: pending per-item review. `production_eligibility`: disabled.

### `bangla_jol` — Bangladesh Journals Online

- `website`: https://www.banglajol.info/index.php/index
- `documentation_url`: official site search https://www.banglajol.info/index.php/index/search; API/OAI-PMH documentation UNVERIFIED.
- `endpoint`: HTML journal/site search; API or OAI-PMH endpoint UNVERIFIED.
- `authentication`: website pages accessible; API auth UNVERIFIED.
- `request_schema`: HTML search only; API request schema UNVERIFIED.
- `response_schema`: HTML journal/article pages; API response schema UNVERIFIED.
- `pagination`: API pagination UNVERIFIED.
- `rate_limits`: UNVERIFIED.
- `free_quota`: UNVERIFIED.
- `commercial_use`: UNVERIFIED; open access alone does not establish commercial permission.
- `content_license`: journal/article-specific. Checked pages showed differing licences including CC BY-NC and CC BY-NC-SA.
- `attribution`: article licence-specific; blanket terms UNVERIFIED.
- `full_text_availability`: PDFs exist for some records; availability and reuse rights are per article.
- `retention_rights`: UNVERIFIED.
- `operational_status`: homepage/journal pages loaded; API status UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official site/search and page/license inspection; no API probe possible. `quota_checked_at`: UNVERIFIED.
- `license_review_status`: pending per-article review. `production_eligibility`: disabled.

### `who_gho` — WHO Global Health Observatory

- `website`: https://www.who.int/data/gho
- `documentation_url`: https://www.who.int/data/gho/info/gho-odata-api; data terms https://www.who.int/about/policies/publishing/data-policy/terms-and-conditions; copyright https://www.who.int/about/policies/publishing/copyright.
- `endpoint`: `https://ghoapi.azureedge.net/api/{IndicatorCode}`; `Indicator` catalogue endpoint.
- `authentication`: live request succeeded without key; formal auth requirements not explicit in checked docs.
- `request_schema`: OData GET, indicator and documented filters such as `$filter`/`$top`.
- `response_schema`: OData JSON `value` collection.
- `pagination`: `$top` observed; continuation/maximum paging rules UNVERIFIED.
- `rate_limits`: UNVERIFIED; owner registry's no-limit assertion is not confirmed.
- `free_quota`: UNVERIFIED.
- `commercial_use`: WHO data terms grant reuse for public-health purposes, prohibit uses promoting a commercial enterprise/product/service, and may require data cessation/destruction within seven days; third-party credited data excluded. Brintellio commercial product is not eligible under these terms absent written rights/legal clearance.
- `content_license`: WHO data policy terms; third-party source data has separate rights.
- `attribution`: credit WHO and contributing countries as required by terms.
- `full_text_availability`: not applicable; structured indicators.
- `retention_rights`: WHO may require cessation and destruction of copies within seven days; no unrestricted retention right.
- `operational_status`: `Indicator?$top=1` returned HTTP 200 OData JSON.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/legal docs and endpoint probe. `quota_checked_at`: UNVERIFIED (no numeric quota established).
- `license_review_status`: denied for intended commercial product use absent new written rights. `production_eligibility`: ineligible.

### `open_meteo` — Open-Meteo

- `website`: https://open-meteo.com/
- `documentation_url`: https://open-meteo.com/en/docs; terms https://open-meteo.com/en/terms; pricing https://open-meteo.com/en/pricing; licence https://open-meteo.com/en/licence.
- `endpoint`: free `https://api.open-meteo.com/v1/forecast`; paid endpoint uses `customer-api.open-meteo.com`.
- `authentication`: free endpoint no key; paid endpoint uses API key.
- `request_schema`: GET coordinates/variables/time-series query; pagination not applicable to forecast response.
- `response_schema`: JSON weather data; exact response depends on requested variables.
- `pagination`: not applicable/UNVERIFIED for historical datasets.
- `rate_limits`: free API: under 10,000 calls/day, 5,000/hour, 600/minute, 300,000/month per published terms; paid tiers differ.
- `free_quota`: free tier above is non-commercial only.
- `commercial_use`: free tier explicitly non-commercial; paid plans permit commercial use under the relevant terms.
- `content_license`: data CC BY 4.0; API terms remain separate.
- `attribution`: CC BY attribution required.
- `full_text_availability`: not applicable; structured weather data.
- `retention_rights`: provider says API log files are deleted after 90 days; client-side retention UNVERIFIED.
- `operational_status`: live forecast endpoint returned JSON; public status page https://status.open-meteo.com/ reviewed.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/terms/pricing/status and live forecast request. `quota_checked_at`: 2026-12-15 (published limits checked; account quota UNVERIFIED).
- `license_review_status`: pending; no paid plan configured. `production_eligibility`: ineligible for free tier; no paid production registration.

### `nominatim_self_hosted` — Nominatim / OpenStreetMap

- `website`: https://nominatim.org/
- `documentation_url`: https://nominatim.org/release-docs/latest/api/Search/; public policy https://operations.osmfoundation.org/policies/nominatim/; data copyright https://www.openstreetmap.org/copyright.
- `endpoint`: self-hosted `/search`; public endpoint `https://nominatim.openstreetmap.org/search`.
- `authentication`: public endpoint requires identifying User-Agent or Referer; self-hosted auth depends on deployment.
- `request_schema`: GET `q`, `format`, and result options; JSON/ XML/GeoJSON documented.
- `response_schema`: geocoding results; exact fields depend on output format.
- `pagination`: `limit` max 40; page semantics UNVERIFIED.
- `rate_limits`: public service max 1 request/second; no autocomplete/systematic queries; repeated-result caching and use restrictions apply.
- `free_quota`: public service free access is policy-restricted; self-hosted capacity/cost operator-managed.
- `commercial_use`: public service prohibits resale and unsuitable primary-service/bulk use; self-hosting requires independent terms/capacity review.
- `content_license`: ODbL applies to OSM data.
- `attribution`: ODbL attribution and share-alike obligations apply.
- `full_text_availability`: not applicable.
- `retention_rights`: policy imposes caching obligations in specified use cases; general retention duration UNVERIFIED.
- `operational_status`: public query returned HTTP 629 during probe; current service state UNVERIFIED; no self-hosted deployment tested.
- `last_verified_at`: 2026-12-15. `verification_method`: official API docs/policy/licence and public endpoint probe. `quota_checked_at`: 2026-12-15 (published 1 req/s policy checked).
- `license_review_status`: pending ODbL/deployment review. `production_eligibility`: ineligible for public service as a commercial production dependency; self-hosted option disabled pending review.

### `newsapi_org` — NewsAPI.org

- `website`: https://newsapi.org/
- `documentation_url`: https://newsapi.org/docs; pricing https://newsapi.org/pricing; terms https://newsapi.org/terms.
- `endpoint`: `/v2/everything` and `/v2/top-headlines` on `https://newsapi.org`.
- `authentication`: API key required.
- `request_schema`: REST search/headline query; JSON results.
- `response_schema`: JSON article metadata/headline/description/URL; full response schema not exhaustively verified.
- `pagination`: exact pagination details UNVERIFIED in docs retrieved.
- `rate_limits`: Developer plan 100 requests/day; plan-specific higher limits apply.
- `free_quota`: Developer plan is development/testing only, delayed 24 hours, one-month search window; no staging/production.
- `commercial_use`: paid plans marketed for production/commercial use, but plan purchase does not license publisher article content.
- `content_license`: terms prohibit reproducing/republishing copyrighted materials; third-party rights remain with their owners.
- `attribution`: source and publisher terms; universal attribution permission/format UNVERIFIED.
- `full_text_availability`: headlines/descriptions/URLs; full article text not returned.
- `retention_rights`: returned-content retention UNVERIFIED.
- `operational_status`: docs/pricing/terms loaded; live API call requires an account key and was not tested.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/pricing/terms review. `quota_checked_at`: 2026-12-15 (published Developer quota checked; paid account quota UNVERIFIED).
- `license_review_status`: denied for Developer production use; paid content rights still require review. `production_eligibility`: ineligible on Developer plan; paid option not approved.

## Prompt-Only Candidates (`NOT_IN_OWNER_REGISTRY`)

These assessments do not create registry records, IDs, adapters, or runtime configuration.

### Europeana

- `website`: https://www.europeana.eu/; `documentation_url`: https://pro.europeana.eu/page/search; API terms https://pro.europeana.eu/page/api-terms-of-use; rights https://www.europeana.eu/en/rights.
- `endpoint`: `https://api.europeana.eu/record/v2/search.json`.
- `authentication`: API key as `wskey` in tested request.
- `request_schema`: query search GET; response included item metadata and provider links.
- `response_schema`: JSON includes `totalResults`, `itemsCount`, items and per-item `rights`.
- `pagination`: exact parameters/limits UNVERIFIED.
- `rate_limits`: UNVERIFIED; `free_quota`: UNVERIFIED.
- `commercial_use`: UNVERIFIED; official terms page returned 403 to the research client.
- `content_license`: per-item rights include differing values (e.g. CC0 and In Copyright); no blanket rights.
- `attribution`: item/provider requirements; blanket API rule UNVERIFIED.
- `full_text_availability`: provider media/record links; item dependent.
- `retention_rights`: UNVERIFIED.
- `operational_status`: tested search endpoint returned JSON records.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/rights attempts and live search probe. `quota_checked_at`: UNVERIFIED. `license_review_status`: pending. `production_eligibility`: disabled.

### DPLA

- `website`: https://dp.la/; `documentation_url`: https://pro.dp.la/developers/api-codex; requests https://pro.dp.la/developers/requests; policies https://pro.dp.la/developers/policies; responses https://pro.dp.la/developers/responses.
- `endpoint`: `https://api.dp.la/v2/items`.
- `authentication`: 32-character API key supplied as `api_key`; unauthenticated probe returned 403.
- `request_schema`: item search GET with query/fields/page parameters.
- `response_schema`: JSON-LD envelope with count, docs, facets, limit, start.
- `pagination`: page is 1-based, max 100; `page_size` defaults to 10 and maxes at 500.
- `rate_limits`: DPLA says access ordinarily not rate-limited but reserves abuse controls; best effort only.
- `free_quota`: fee status UNVERIFIED.
- `commercial_use`: underlying item rights vary; no blanket content permission established.
- `content_license`: source-provider/item rights; API openness is not an item reuse licence.
- `attribution`: item/provider-specific; blanket rule UNVERIFIED.
- `full_text_availability`: not guaranteed.
- `retention_rights`: UNVERIFIED.
- `operational_status`: docs loaded; authenticated endpoint status UNVERIFIED because no key was available.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/policies and unauthenticated probe. `quota_checked_at`: 2026-12-15 (published policy checked; live quota UNVERIFIED). `license_review_status`: pending. `production_eligibility`: disabled.

### SEC EDGAR

- `website`: https://www.sec.gov/edgar; `documentation_url`: https://www.sec.gov/edgar/sec-api-documentation; fair access https://www.sec.gov/os/accessing-edgar-data.
- `endpoint`: submissions JSON pattern `https://data.sec.gov/submissions/CIK##########.json`; companyfacts pattern under `/api/xbrl/companyfacts/`.
- `authentication`: UNVERIFIED in this check.
- `request_schema`: UNVERIFIED (official docs/host requests blocked with 403).
- `response_schema`: UNVERIFIED.
- `pagination`: UNVERIFIED.
- `rate_limits`: UNVERIFIED; owner research's 10 req/s claim was not independently verified.
- `free_quota`: UNVERIFIED.
- `commercial_use`: UNVERIFIED; public filings do not establish rights in all submitted exhibits.
- `content_license`: UNVERIFIED.
- `attribution`: UNVERIFIED.
- `full_text_availability`: filings may expose documents; rights/reuse status UNVERIFIED.
- `retention_rights`: UNVERIFIED.
- `operational_status`: official docs and `data.sec.gov` probe returned 403 to research client; actual provider status UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official docs/data host probe (blocked). `quota_checked_at`: UNVERIFIED. `license_review_status`: pending. `production_eligibility`: disabled.

### NASA APIs

- `website`: https://api.nasa.gov/; media guidance https://www.nasa.gov/nasa-brand-center/images-and-media/.
- `documentation_url`: https://api.nasa.gov/#getting-started (candidate APOD docs; this is not verification of every NASA API).
- `endpoint`: candidate `https://api.nasa.gov/planetary/apod`.
- `authentication`: API key available through NASA API portal; tested endpoint returned 503, so actual request auth UNVERIFIED.
- `request_schema`: endpoint schema UNVERIFIED.
- `response_schema`: endpoint schema UNVERIFIED.
- `pagination`: UNVERIFIED.
- `rate_limits`: UNVERIFIED. `free_quota`: UNVERIFIED.
- `commercial_use`: NASA media is generally not U.S.-copyrighted, but third-party content, publicity rights and commercial endorsement/merchandise restrictions apply; per asset/API review required.
- `content_license`: no blanket API asset licence verified; third-party content may be copyrighted.
- `attribution`: avoid implied NASA endorsement; asset-specific requirements UNVERIFIED.
- `full_text_availability`: UNVERIFIED/not relevant to APOD media candidate.
- `retention_rights`: UNVERIFIED.
- `operational_status`: API portal loaded; APOD request returned 503; provider status UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/media docs and one endpoint probe. `quota_checked_at`: UNVERIFIED. `license_review_status`: pending per API/asset. `production_eligibility`: disabled.

### USGS (Earthquake Catalog API only)

- `website`: https://www.usgs.gov/; `documentation_url`: https://earthquake.usgs.gov/fdsnws/event/1/; copyright https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits.
- `endpoint`: `https://earthquake.usgs.gov/fdsnws/event/1/query`.
- `authentication`: no key used in tested query; formal auth terms UNVERIFIED.
- `request_schema`: GET query; tested `format=geojson&limit=1`.
- `response_schema`: GeoJSON FeatureCollection; XML, CSV, KML, text formats also documented.
- `pagination`: `limit` and `offset`; max `limit` 20,000.
- `rate_limits`: numeric request rate UNVERIFIED.
- `free_quota`: UNVERIFIED.
- `commercial_use`: USGS-authored/produced data is public domain; third-party components may differ.
- `content_license`: public domain for USGS data, not blanket permission for all USGS-hosted content.
- `attribution`: USGS requests credit; identifiers/trademarks and third-party items require care.
- `full_text_availability`: structured event data only.
- `retention_rights`: general retention terms UNVERIFIED.
- `operational_status`: test returned HTTP 200 GeoJSON.
- `last_verified_at`: 2026-12-15. `verification_method`: official endpoint/docs/copyright review and live request. `quota_checked_at`: UNVERIFIED (no numeric limit found). `license_review_status`: pending source scope. `production_eligibility`: disabled.

### NOAA / NCEI (daily summaries endpoint only)

- `website`: https://www.noaa.gov/; `documentation_url`: https://www.ncei.noaa.gov/support/access-data-service-api-user-documentation; disclaimer https://www.noaa.gov/disclaimer.
- `endpoint`: `https://www.ncei.noaa.gov/access/services/data/v1`.
- `authentication`: no token used in sample request; formal requirements vary by dataset and are UNVERIFIED.
- `request_schema`: GET dataset/station/date range/format; parameters vary by dataset.
- `response_schema`: CSV, SSV, JSON, PDF or NetCDF as supported by dataset.
- `pagination`: UNVERIFIED.
- `rate_limits`: UNVERIFIED. `free_quota`: UNVERIFIED.
- `commercial_use`: cited disclaimer covers external-link endorsement, not data reuse rights; commercial terms UNVERIFIED.
- `content_license`: UNVERIFIED for blanket NCEI data; dataset-specific terms must be checked.
- `attribution`: UNVERIFIED.
- `full_text_availability`: not applicable; structured observations.
- `retention_rights`: UNVERIFIED.
- `operational_status`: tested daily-summaries query returned records; docs mention cloud migration delays.
- `last_verified_at`: 2026-12-15. `verification_method`: official NCEI API docs/disclaimer and live request. `quota_checked_at`: UNVERIFIED. `license_review_status`: pending dataset-by-dataset. `production_eligibility`: disabled.

### PubMed

- `website`: https://pubmed.ncbi.nlm.nih.gov/; `documentation_url`: https://www.ncbi.nlm.nih.gov/books/NBK25501/; policy https://www.ncbi.nlm.nih.gov/home/about/policies/.
- `endpoint`: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi` and `efetch.fcgi`.
- `authentication`: specific current key/auth behavior UNVERIFIED in this check.
- `request_schema`: E-utilities GET parameters include database, term, email and tool guidance.
- `response_schema`: E-utilities formats vary; exact schema UNVERIFIED in this check.
- `pagination`: UNVERIFIED in accessible manual.
- `rate_limits`: NCBI policy says max 3 requests/second; scripts over 100 requests should run outside weekday peak hours.
- `free_quota`: fees UNVERIFIED; public E-utilities use is described.
- `commercial_use`: NCBI does not claim copyright on PubMed abstracts, but rights may belong to publishers/authors.
- `content_license`: abstract/citation is not full text; comply with rights-holder terms.
- `attribution`: NCBI copyright disclaimer must be evident; publisher terms may add requirements.
- `full_text_availability`: PubMed primarily citation/abstract; PMC is separate.
- `retention_rights`: UNVERIFIED.
- `operational_status`: official policy loaded; manual browser challenge prevented full docs verification; endpoint status UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official E-utilities/policy docs and access attempt. `quota_checked_at`: 2026-12-15 (published 3 req/s policy checked; account quota UNVERIFIED). `license_review_status`: pending. `production_eligibility`: disabled.

### PMC (PubMed Central)

- `website`: https://pmc.ncbi.nlm.nih.gov/; `documentation_url`: https://pmc.ncbi.nlm.nih.gov/tools/oai/; copyright https://pmc.ncbi.nlm.nih.gov/about/copyright/.
- `endpoint`: PMC OAI-PMH `https://pmc.ncbi.nlm.nih.gov/api/oai/v1/mh/`.
- `authentication`: UNVERIFIED in docs checked.
- `request_schema`: OAI-PMH 2.0 verbs such as `GetRecord` and `ListRecords`; `metadataPrefix=pmc` for full text where permitted.
- `response_schema`: XML metadata/full-text; licensed record dependent.
- `pagination`: `ListRecords` up to 10 and `ListIdentifiers` up to 50 per request; `resumptionToken` for continuation.
- `rate_limits`: 3 requests/second; more than 100 requests should run off-peak and without concurrent requests.
- `free_quota`: API fee UNVERIFIED.
- `commercial_use`: depends on article licence; free access alone is not permission.
- `content_license`: per-article licence; main site systematic downloads prohibited, automated retrieval restricted to specified services including OAI-PMH, PMC Cloud, E-utilities.
- `attribution`: per-article terms; universal format UNVERIFIED.
- `full_text_availability`: subset only; PMC full text may be retrieved via approved automated services subject to licence.
- `retention_rights`: per-article rights; general retention duration UNVERIFIED.
- `operational_status`: docs loaded; direct test hit rate limiting, current endpoint status UNVERIFIED.
- `last_verified_at`: 2026-12-15. `verification_method`: official OAI/copyright docs and endpoint probe. `quota_checked_at`: 2026-12-15 (published 3 req/s checked; live quota UNVERIFIED). `license_review_status`: pending per article. `production_eligibility`: disabled.

### Zenodo

- `website`: https://zenodo.org/; `documentation_url`: https://developers.zenodo.org/; terms https://about.zenodo.org/terms/.
- `endpoint`: records search pattern `https://zenodo.org/api/records?q=...`.
- `authentication`: API token documentation exists; public-search auth specifics UNVERIFIED.
- `request_schema`: HTTPS REST API, descriptive User-Agent recommended.
- `response_schema`: JSON record metadata and file links; exact schema is versioned by API.
- `pagination`: documented in REST API docs; exact limits UNVERIFIED in reviewed material.
- `rate_limits`: HTTP 429 documented; numeric rate UNVERIFIED.
- `free_quota`: no numeric request quota or API fee verified.
- `commercial_use`: metadata and item files have separate rights; no blanket commercial content permission.
- `content_license`: metadata generally CC0 unless specified; each file/record retains its stated licence.
- `attribution`: file/item licence-specific; Zenodo terms do not transfer IP rights.
- `full_text_availability`: record/file-specific.
- `retention_rights`: download does not transfer rights; downstream retention UNVERIFIED.
- `operational_status`: official API docs and terms loaded; live record search not checked.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/terms documentation. `quota_checked_at`: 2026-12-15 (429/rate documentation checked; numeric quota UNVERIFIED). `license_review_status`: pending per item. `production_eligibility`: disabled.

### Hugging Face datasets

- `website`: https://huggingface.co/datasets; `documentation_url`: https://huggingface.co/docs/hub/en/api; rate limits https://huggingface.co/docs/hub/en/rate-limits; terms https://huggingface.co/terms-of-service.
- `endpoint`: `https://huggingface.co/api/datasets?search=...&limit=...` and `/api/datasets/{repo_id}`.
- `authentication`: public search worked anonymously; private/gated content requires authorization.
- `request_schema`: GET search/filter/limit.
- `response_schema`: JSON dataset records with descriptions, tags and licence metadata.
- `pagination`: `limit` works; further pagination semantics UNVERIFIED.
- `rate_limits`: docs list 5-minute buckets with anonymous API 500 and free-user API 1,000, but table was dated September 2025; current limits UNVERIFIED.
- `free_quota`: public search is available without payment; current quotas UNVERIFIED.
- `commercial_use`: depends on the dataset and underlying sources; Hub API access is not blanket commercial rights.
- `content_license`: each dataset card/licence applies; live GLUE example points to source dataset terms.
- `attribution`: per-dataset terms.
- `full_text_availability`: downloadable files vary by repository access and licence.
- `retention_rights`: UNVERIFIED.
- `operational_status`: public dataset API returned JSON records.
- `last_verified_at`: 2026-12-15. `verification_method`: official API/terms/rate docs, live public search, and dataset-card inspection. `quota_checked_at`: 2026-12-15 (published dated rate table reviewed; current account quota UNVERIFIED). `license_review_status`: pending per dataset. `production_eligibility`: disabled.

## Decision

No source has `production_eligibility=eligible`. No provider adapter is instantiated by `backend/src/providers/registry.ts`; all require written commercial/content-rights approval, source-specific retention review, and a fresh operational/quota check before any production registration. Do not turn a free/public API, OA label, CC0 metadata licence, RSS feed, or full-text URL into an implied article-content licence.
