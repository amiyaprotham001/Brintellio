# Content and License Policy

## Default Deny

An API key, public endpoint, free tier, RSS feed, open-access label, search hit, abstract, excerpt, `fullTextUrl`, or downloadable file is not by itself permission to retain, display, summarize, redistribute, or commercially use content. Evaluate API terms and the specific record/dataset/article licence for Brintellio's commercial service and each requested operation. Unknown rights are denied pending review.

No provider is currently eligible or enabled. Do not scrape around missing permission. Never bypass paywalls, authentication, robots/access controls, CAPTCHAs, usage limits, or provider rate limits.

## Permission Dimensions

Rights review must record, separately:

- Commercial use by Brintellio, including whether the license permits a commercial SaaS product and derived summaries.
- Metadata storage and retention duration; deletion/withdrawal obligations.
- Display of title, abstract, snippet, source name, image, and full text.
- AI processing/summarization and whether derived outputs may be retained/displayed.
- Attribution, notices, source links, share-alike, and restrictions on modifications.
- Full-text acquisition route and API-specific automated retrieval policy.
- Geographic, user, rate, redistribution, sublicensing, and plan restrictions.
- Third-party rights in embedded images, documents, datasets, or publisher contributions.

Store the authoritative source URL, checked date, reviewer/approval, licence/version, individual permissions (`store`, `display`, `summarize`), scope, and expiration/recheck date. The current canonical schema has per-use booleans and a review state, but no legal approval workflow or durable license decision ledger; do not treat schema fields alone as legal approval.

## Source-Specific Rules

- **GDELT DOC 2.0:** treat as discovery/index metadata and a source URL. GDELT's dataset commercial-use statement does not grant rights to full-text articles, images, or publisher snippets. No article fetch/republication without publisher authorization.
- **BBC Bangla RSS:** headlines/excerpts/links are copyrighted publisher content. Business feed use requires BBC permission/licensing. Do not enable without a written licence and its display/retention/attribution terms.
- **Jago News RSS:** feed includes a publisher copyright notice; no explicit commercial syndication grant was verified. Do not reproduce excerpts/full articles unless publisher terms grant it.
- **OpenAlex:** CC0 covers OpenAlex metadata only. OA location is discovery, not the article's licence. Inspect each work's licence for downloading, storing, displaying, and summarizing the full text.
- **Crossref:** metadata is generally reusable, but some abstracts may be copyrighted. Crossref links and TDM flags do not themselves grant full-text access/reuse; apply publisher/article terms.
- **Europe PMC:** review the specific article's OA licence and identifier. The OA subset is copyrighted under varied licences; most full text is outside it. Follow the permitted automated retrieval endpoint and article-specific retention terms.
- **World Bank:** CC BY 4.0 is the default for covered datasets, not universal for every indicator. Check each indicator's provider/licence and preserve required World Bank/contributor attribution and pass-through terms.
- **Wikidata:** CC0 applies to structured Wikidata data. It does not license external works linked from an entity page or all surrounding wiki text.
- **Internet Archive:** check `licenseurl`/rights for every item and file. Missing or ambiguous rights means no file download, retention, display, or summarization.
- **BanglaJOL:** open-access status is not a commercial licence. Check each article/journal licence; non-commercial licences are incompatible with commercial reuse absent separate permission.
- **WHO GHO:** official terms restrict use to public-health purposes and prohibit use promoting a commercial enterprise/product/service; source material may be excluded and the terms permit cessation/destruction demands. Treat as ineligible for Brintellio commercial product without written rights and legal review.
- **Open-Meteo:** free API tier is non-commercial and ineligible for Brintellio. Paid commercial access would require a separately approved plan and current terms; CC BY 4.0 data attribution still applies.
- **Nominatim / OSM:** public Nominatim service has restrictive usage policy, including limits on bulk/reselling and primary-service usage. Self-hosting is a separate decision; ODbL attribution/share-alike and database obligations require legal review.
- **NewsAPI.org:** Developer plan is not production eligible; paid API access does not permit republication of copyrighted publisher content. Keep the returned metadata/link distinct and obtain necessary content rights.
- **Europeana:** record-level rights vary, including In Copyright items. Use only rights-filtered records with item-level commercial/display/retention permission. API terms were not retrievable in the verification pass.
- **DPLA:** item/provider rights govern; API access does not license source material. No blanket commercial-use right was verified.
- **SEC EDGAR:** public filing access is not blanket permission for third-party exhibits, images, or submitted documents. Source access/terms remain unverified; do not enable until reviewed.
- **NASA:** U.S. government media is often public domain but not universally; third-party material, publicity rights, and NASA endorsement/merchandise restrictions apply. Review each asset/API.
- **USGS:** public-domain status applies to USGS-authored/produced data, not every third-party component or USGS-hosted asset; preserve requested credit and review the exact dataset.
- **NOAA/NCEI:** the checked disclaimer is not a data reuse licence. Verify the exact dataset's commercial terms, attribution, and retention before use.
- **PubMed:** citations/abstracts do not grant publisher full-text rights. Follow NCBI policy and the rights holder's terms.
- **PMC:** use only approved automated retrieval mechanisms; systematic downloads from the main site are prohibited. Each article has its own rights. A free-to-read article is not necessarily reusable.
- **Zenodo:** metadata is generally CC0 unless specified; files keep their own licences. Check each record and file before any commercial use or retention.
- **Hugging Face datasets:** review the dataset card, repository licence, original dataset licence, and underlying third-party terms. Hub availability does not convey downstream rights.

## Full-Text and Derived Content

Before full-text retrieval, verify the rights at record level and use only the official documented endpoint. Then evaluate each operation independently:

1. Fetch: authorized acquisition route and quota.
2. Store: explicit retention and deletion permission.
3. Display: user audience, excerpt/full-work scope, attribution, and redistribution rights.
4. Summarize: permission for automated processing and derived output retention/display.

If any operation is not approved, do not perform that operation. The default output is allowed metadata and the publisher's original URL with an honest `metadata only`, `link only`, or `full text unavailable` status. Do not represent a metadata-only summary as a full-article summary. Derived summaries still require citation/provenance and must respect provider restrictions on derivative use.

## Runtime Enforcement

`mayUseFullText(record, usage)` in `backend/src/providers/canonical.ts` is a fail-closed guard: it requires `fullTextStatus=available`, `licenseReviewStatus=approved`, a licence ID or URL, and the requested explicit permission. Missing/unknown permissions deny use. Provider production execution independently requires current, complete verification, HTTPS documentation, explicit production eligibility, approved license review, and recent documentation/quota checks in `backend/src/providers/runtime.ts`.

These checks are necessary but do not replace legal review, record-level licence parsing, a persisted approval ledger, takedown/deletion workflows, or provider-specific terms enforcement. Until those exist and the owner approves the provider, leave it unregistered/disabled.

## Attribution and Retention Operations

Where use is permitted, render attribution close to the content and include the original source link. Retain the source licence URL/version and date checked. Keep source records separate when multiple publishers report the same event. Honor licence expiry, takedown, withdrawal, and source deletion requests; purge cached and derived content when required and retain only a minimal audit record if legally permitted. Current provider caches are in-process HTTP response caches with TTL and bounded entries, not durable content storage; do not confuse HTTP caching with permission to retain provider content.
