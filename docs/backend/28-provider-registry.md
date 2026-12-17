# Global Provider Registry

## Source of Truth

The owner-provided registry is `docs/research/Brintellio_Provider_Registry.json` (14 records, version `2026-12-15`); its companion narrative is `docs/research/Brintellio_Data_Source_Report_Refined.md`. Both files were read and left unchanged. Their old `recommended_core` labels and `last_verified_date` values are candidate research, not production approvals: the narrative itself says its facts were not newly verified.

The separate provider verification record is `docs/backend/29-provider-verification.md`. It records the required `last_verified_at`, `verification_method`, `documentation_url`, `quota_checked_at`, `license_review_status`, and `production_eligibility`. Unknown fields remain explicitly `UNVERIFIED`. No candidate is marked eligible or enabled.

## Owner Registry Records

These are the exact IDs already present in the owner registry; no records or provider IDs were fabricated. Operational treatment below is based on the official-document review, not the original recommendation field.

| Provider ID | Provider / group | Verification state and decision |
|---|---|---|
| `gdelt_doc_2_0` | GDELT DOC 2.0 / news discovery | Endpoint returned 429 during a limited probe; metadata/link discovery only. Rate quota and publisher-content rights remain unverified. Disabled. |
| `bbc_rss` | BBC World Service RSS / Bengali news | Feed reachable; business RSS use requires permission/licensing. No commercial production use approved. Disabled. |
| `jago_news_24_rss` | Jago News 24 RSS / Bengali news | Feed reachable and publisher copyright notice observed; commercial reuse terms unverified. Disabled. |
| `openalex` | OpenAlex / scholarly metadata | Official docs specify key/budget/paging and CC0 OpenAlex data; per-work article rights and quota account state remain separate. Metadata-only design candidate, still disabled. |
| `crossref` | Crossref REST / DOI metadata | Public/polite/Plus rate tiers documented; metadata reuse differs from abstracts/full text. Disabled pending legal and quota review. |
| `europe_pmc` | Europe PMC / life-sciences metadata | API responds; OA rights are record-specific. Page-size/quota and broad retention terms are not fully verified. Disabled. |
| `world_bank` | World Bank Indicators / public statistics | API responds; general CC BY default has third-party dataset exceptions. Check every dataset/indicator. Disabled. |
| `wikidata` | Wikidata SPARQL / knowledge graph | CC0 data; endpoint returned 429 and service is migrating from v1 to v2. Disabled pending endpoint/quota review. |
| `who_gho` | WHO GHO / health statistics | API responds; official terms restrict licensed data to public-health purposes and prohibit commercial-product promotion. Ineligible for Brintellio commercial product absent new written rights. |
| `internet_archive` | Internet Archive / archives | Item-level rights and retention vary; search/metadata endpoint status was not established in the probe. Disabled. |
| `bangla_jol` | BanglaJOL / academic | Official site/search exists; API/OAI-PMH is unverified and rights vary per journal/article. Disabled. |
| `open_meteo` | Open-Meteo / weather | Free tier is non-commercial; paid terms differ. Free tier is ineligible for Brintellio commercial use; no paid plan configured. |
| `nominatim_self_hosted` | Nominatim / geocoding | Public service has strict usage rules and is unsuitable as a production dependency/resale service. Self-hosting would require separate capacity, ODbL and attribution review. Disabled. |
| `newsapi_org` | NewsAPI.org / news | Developer plan is development-only and not production eligible; paid access does not grant rights to republish publisher content. Disabled. |

## Explicit Prompt-Only Candidates

These names were explicitly supplied in PROMPT 06 but have no record in the owner JSON. They are tracked here only as unverified review targets. No `provider_id`, endpoint policy, credentials, quota, or adapter was invented for them.

| Candidate | Current registry state |
|---|---|
| Europeana | `NOT_IN_OWNER_REGISTRY`; search API responded, but item rights vary and official API terms were not retrievable in the check; disabled. |
| DPLA | `NOT_IN_OWNER_REGISTRY`; key-required API was not successfully authenticated; item/provider rights require review; disabled. |
| SEC EDGAR | `NOT_IN_OWNER_REGISTRY`; official docs/data host probes returned 403 to the research client; access details remain unverified; disabled. |
| NASA APIs | `NOT_IN_OWNER_REGISTRY`; APOD is one candidate only, API probe returned 503, and each API/media asset has separate terms; disabled. |
| USGS | `NOT_IN_OWNER_REGISTRY`; one Earthquake API returned data; this is not blanket verification of all USGS sources; disabled. |
| NOAA | `NOT_IN_OWNER_REGISTRY`; one NCEI dataset endpoint returned data; dataset-specific terms and pagination remain unverified; disabled. |
| PubMed | `NOT_IN_OWNER_REGISTRY`; metadata/abstracts are distinct from PMC full text and article reuse; disabled. |
| PMC | `NOT_IN_OWNER_REGISTRY`; automated retrieval is limited to specified services and article licenses; disabled. |
| Zenodo | `NOT_IN_OWNER_REGISTRY`; metadata and files have different rights; per-record license review required; disabled. |
| Hugging Face datasets | `NOT_IN_OWNER_REGISTRY`; per-dataset and underlying-source licenses vary; disabled. |

## Runtime State

`backend/src/providers/registry.ts` exports an empty runtime `providerRegistry`. The adapter framework does not load arbitrary registry JSON as executable configuration and has no production registrations. A provider can only be added by a reviewed adapter registration; the runtime rejects disabled registrations, and production additionally requires every verification fact, a current docs/quota review, explicit eligibility and approved license review. Thus a candidate appearing in either research file cannot silently become a production source.

Do not add owner-registry values to code by copying estimates. When a record changes, update the owner JSON only with owner authorization, preserve its ID, attach official evidence in verification docs, and rerun license/quota review. Never put provider API keys in the registry or browser bundle.

The detailed evidence, unknown fields, quota check state, license review, and eligibility for these records and the prompt-only candidates are in `docs/backend/29-provider-verification.md`. Framework and data-flow constraints are in documents 30-32.
