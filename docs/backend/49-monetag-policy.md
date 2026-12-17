# Monetag Advertising Policy

**Status:** BLOCKED before implementation or script activation. Official Monetag publisher documentation, privacy policy, and terms were reviewed on 2026-12-16. Publisher account/site registration, acceptance, ad-zone approval, chosen format, consent platform, and legal review are all unverified. No ad script is installed, and no approval or revenue is claimed.

## Binding Product Constraints

- Monetag is for **eligible Free users only**; all paid users are excluded from Free-plan ads.
- The eligibility definition and the owner-approved placement list are not present. No placements are approved by this document.
- Never serve ads in or over checkout, billing, private documents, sensitive settings, admin, authentication/security flows, or any other account/private-content surface.
- A feature flag defaults off. If billing entitlement or consent cannot be verified, do not load the script.

## Verified Monetag Requirements and Risks

- Publisher onboarding requires an account, website/domain registration and verification, then creation of an ad zone and installation of its provided tag. The owner has not confirmed registration, acceptance, site verification, publisher account, or generated zone/tag.
- Monetag lists OnClick/Popunder, Push Notifications, In-Page Push, Vignette Banner, Direct Link, and MultiTag. MultiTag bundles OnClick, Push Notifications, In-Page Push, and Vignette Banner; this broader behavior is not approved as a default format.
- Monetag instructs publishers to install generated tags in the page `<head>`; some formats also require a `sw.js` file at the site root. Do not copy a script/site-verification artifact from an account or install it globally in the app. Choose a format and confirm exact route behavior before implementation.
- Monetag's publisher agreement requires a publicly available privacy policy describing personal-data collection/use/storage/disclosure, disclosure of third-party advertising cookies, and clear information about terminal-device storage/access. It states that prior informed opt-in consent is required before such device access for EU users. Applicable jurisdictional requirements and the correct consent mechanism still require owner/legal review; this document is not legal advice.
- Monetag's privacy policy describes collection of end-user browsing details such as page URL, referrer, IP, country/region, browser, and operating system for relevant ads/fraud detection. Minimize exposure and never put ad tags on private content routes or pass user/document identifiers in ad URLs/DOM attributes.
- Monetag says it manually selects ad types and can block specific ads on request, but also disclaims a guarantee against malicious ads. A third-party script executes in the page context and remains a security/privacy risk. Its exact script hosts, CSP requirements, data flows, and tag safety have not been inspected from a publisher account.
- Monetag's publisher content rules prohibit specified unlawful, infringing, deceptive, adult/torrent, and other content. Site eligibility and ongoing content compliance must be confirmed against the current agreement.

## Activation Controls Required

- Keep `MONETAG_ENABLED=false` by default and require an explicit deployment flag plus an owner-approved, route-scoped placement configuration. A global layout/head injection is prohibited.
- On every request/render, resolve entitlement server-side. Only the approved Free state may be eligible; active/past-due/canceling/trial/refund/unknown billing states follow the owner matrix, and all paid states are denied. UI-only checks are insufficient.
- Require valid, current consent before loading non-essential tags wherever applicable. The consent decision must be recorded according to the approved privacy policy and consent system; consent withdrawal stops future loads. Do not assume that a privacy-policy link alone is consent.
- Allow only named public placements and one individually approved ad-zone format. Exclude all specified sensitive and private routes. Never include tags in server-rendered private document views or checkout flows.
- Treat supplied Monetag scripts as exact vendor code, not interpolated user input. Review integrity/versioning support, network destinations, CSP, service worker effect, cache and route behavior; do not invent static hashes for mutable external scripts. Block activation until security and privacy review pass.
- Preserve a kill switch and verify paid-user exclusion at both server configuration and rendered-network-request levels. Ad blockers, network failures, unknown consent, provider outage, or missing zone IDs must fail without breaking the application.
- Review current terms, privacy policy, publisher account acceptance, site/domain verification, selected format, geographical/consent behavior, content policy, and revenue reporting conditions before launch. Monetag dashboard's finalized stats prevail over provisional API estimates per its publisher agreement; no revenue estimate is made here.

## Test Matrix Required

- Eligible Free plus consent and explicit flag loads only the approved tag on an approved public placement.
- Paid users never load or request ad scripts; test every paid lifecycle state defined by the future plan matrix.
- Private documents, settings, admin, checkout, billing, authentication, and security routes never render or request the tag.
- Missing/unknown entitlement, disabled feature flag, missing/withdrawn consent, absent tag/zone, or unknown route all suppress ads.
- Route navigation and cached/server-rendered HTML do not leak script, service-worker, ad creative, or private identifiers across routes/users.
- CSP and network-destination tests match the approved vendor tag; tag failure or blocked third-party requests do not block core application use.

## Official Sources Reviewed

- [Monetag publisher signup](https://help.monetag.com/en/articles/6726305-how-do-i-get-started-as-a-publisher-signing-up)
- [Add and verify a website](https://help.monetag.com/en/articles/6726312-how-do-i-get-started-as-a-publisher-add-and-verify-your-website-s)
- [Create ad zones](https://help.monetag.com/en/articles/6726314-how-do-i-get-started-as-a-publisher-creating-ad-channels)
- [Install Monetag tags](https://help.monetag.com/en/articles/6726318-how-do-i-get-started-as-a-publisher-paste-the-ad-channel-tag-on-your-website)
- [Monetag ad formats](https://help.monetag.com/en/collections/3708773-ad-formats)
- [Multitag format](https://help.monetag.com/en/articles/6726670-multitag-all-in-one)
- [Publisher content rules](https://help.monetag.com/en/articles/6726292-website-content-main-rules-for-publishers)
- [HTTPS/script guidance](https://help.monetag.com/en/articles/6726712-are-monetag-ad-tags-compatible-with-https-ssl)
- [Publisher Agreement / Terms](https://monetag.com/terms/)
- [Monetag Privacy Policy](https://monetag.com/privacy/)

Recheck current contract terms and ad-tag behavior, obtain account/site approvals, and have the owner/legal reviewer approve placements and consent behavior before implementation. No ad code or tests were added while these release gates remain unresolved.
