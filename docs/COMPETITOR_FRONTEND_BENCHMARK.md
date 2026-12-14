# Frontend Task Benchmark

Status: **PARTIAL, research input, not visual acceptance**. Access date for every reference below: 2026-12-13 UTC. These notes are a text/HTML review using public web fetch, not an authenticated browser walkthrough. Vendor help and marketing text describes intended behavior; it does not prove the live workflow works. Unless explicitly stated, click counts, error states, responsive behavior, contrast, keyboard behavior and screen-reader behavior were **not inspected**. No external user testing was performed. Prompt Master parts A5/A6 were not found in the repository.

## Brintellio Baseline

The following existing P02 screenshots were opened on 2026-12-13. They are historical captures, not fresh screenshots of the current working tree. Viewport information is taken from the filenames and P02, not newly measured. Screenshot paths are local temporary files and may not persist.

| Screenshot | What can be seen | Preserve / limitation |
| --- | --- | --- |
| `C:/Users/amiya/AppData/Local/Temp/kilo/p02_current_desktop_home.png` | `/`, desktop light, signed-out static state, exact viewport not recorded: editorial heading, paper/teal palette, workspace-preview action and grouped capability list. | Preserve typography and concise capability hierarchy; the historical 'no sign-in' copy is stale, and the image does not prove CTA behavior. |
| `C:/Users/amiya/AppData/Local/Temp/kilo/p02_current_mobile_home.png` | `/`, mobile light, signed-out static state, exact viewport not recorded: stacked headline, visible primary action and menu trigger. | Preserve readable stacked hierarchy; closed-menu screenshot cannot prove focus, interaction or text reflow. |
| `C:/Users/amiya/AppData/Local/Temp/kilo/p02_features_1440.png` | `/features`, 1440 x 900 light, signed-out static state: ordered feature descriptions and explicit service caveat. | Preserve the distinction between product intent and service availability; statuses must reflect current evidence. |
| `C:/Users/amiya/AppData/Local/Temp/kilo/p02_login_1440.png` | `/login`, 1440 x 900 light, empty form: persistent field labels and recovery link beside an editorial panel. | Preserve labels and recovery path; credentials and recovery were not exercised. The historic agreement statement is not approved legal copy. |
| `C:/Users/amiya/AppData/Local/Temp/kilo/p02_current_mobile_login.png` | `/login`, mobile light, empty form, exact viewport not recorded: single-column form with visible fields and action. | Preserve form order; no keyboard or screen-reader pass. Historic legal copy is not approval evidence. |

Protected page baselines: **NOT INSPECTED**. P02's protected requests redirected to login; they are not screenshots of protected surfaces. Dark themes, Bengali rendering, loading/errors, filters and actual mobile interactions: **NOT INSPECTED**. Current screenshots and authenticated task walkthroughs are required before redesigning each page.

## Reference Evidence Ledger

Observation is limited to the fetched page's text/HTML; links to images or product claims are not treated as visual or interactive inspection.

| ID | Reference and inspected public surface | Direct observation | Limit |
| --- | --- | --- | --- |
| F | [Feedly News Reader](https://feedly.com/news-reader) | The product page describes following sources, searching them and saving items with notes; it provides a news-reader start action. | Marketing claims; actual feed, search and save not inspected. |
| B | [BBC News](https://www.bbc.com/news) | Public news listing exposes headline, summary, relative time and section for many items, and separates news and audio sections. | Text/HTML only; exact article, device layout and keyboard behavior not inspected. |
| P | [Perplexity: What is Perplexity?](https://www.perplexity.ai/help-center/en/articles/10352155-what-is-perplexity) | Help text describes answers with citations and links to original sources. | Vendor description; actual answer/citation interaction not inspected. |
| E | [Elicit Research Agent](https://support.elicit.com/en/articles/14756886-elicit-s-research-agent) | Help text describes question, optional clarification, task progress, source-linked output and follow-up; saved and broader sources are distinguished. | Vendor description; signed-in workflow and timing not inspected. |
| S | [Semantic Reader](https://www.semanticscholar.org/product/semantic-reader) | Public product text describes in-context citation cards, table of contents and library saving, with availability caveats. | Marketing text and image descriptions; live reader and accessibility not inspected. |
| Z | [Zotero PDF Reader](https://www.zotero.org/support/pdf_reader) | Documentation describes item context, PDF tabs, notes, highlights and table of contents. | Help documentation; actual reader and keyboard operation not inspected. |
| ZC | [Zotero Collections and Tags](https://www.zotero.org/support/collections_and_tags) | Documentation distinguishes collections from tags and explains organizing items. | Documentation, not a live organization task. |
| R | [Raindrop Collections](https://help.raindrop.io/collections) | Help describes an Unsorted inbox, collection creation and moving bookmarks; documented desktop creation uses name and Enter. | Help text; signed-in state, error handling and layout not inspected. |
| N | [Notion Search](https://www.notion.com/help/search) | Help describes a search entry, shortcuts, result filters, recent pages and differing scopes for page and workspace search. | Documentation; no live shortcut, search result or accessibility test. |
| NW | [Notion Workspaces](https://www.notion.com/help/create-delete-and-switch-workspaces) | Help recommends starting simply and describes named workspace switching. | Documentation; collaboration and switching not inspected. |
| G | [Google Account Recovery](https://support.google.com/accounts/answer/7682439?hl=en) | Public help separates forgotten password, forgotten email and other recovery paths. | Recovery flow and account behavior not inspected. |
| SP | [Spotify Podcasts and Shows](https://support.spotify.com/us/article/podcasts-and-shows/) | Help lists browse-to-show-to-play steps and play, speed and skip controls on mobile and desktop. | Documentation; player, responsiveness and media behavior not inspected. |
| SR | [Spotify Password Reset](https://support.spotify.com/us/article/reset-password/) | Help gives reset-email steps and separate remedies for missing email, invalid link and rate limiting. | Documentation, not a live recovery test. |
| NL | [NotebookLM Guide](https://support.google.com/notebooklm/answer/16296687?hl=en) | Public guide describes source-grounded notebooks, citations and audio overviews. | Documentation; live source selection, citations and audio not inspected. |
| PP | [Perplexity Privacy Notice](https://www.perplexity.ai/hub/legal/privacy-policy) | Public notice presents an update date, scope and data-rights contact directions. | Legal content is organization-specific and must not be copied or applied to Brintellio. |
| BP | [BBC Studios Privacy Policy](https://www.bbc.com/pages/privacy-policy) | Public policy identifies an update date, scope and numbered sections. | Organization-specific text; live accessibility and legal suitability not assessed. |
| PC | [Perplexity Contact Help](https://www.perplexity.ai/help-center/en/articles/10354891-how-can-i-contact-the-perplexity-team) | Help separates community questions from account/billing support and links to the support entry. | Signed-in contact submission and delivery not inspected. |
| SC | [Spotify Contact Support](https://support.spotify.com/us/contact-spotify-support/) | Public request led to a sign-in/JavaScript requirement. | Contact workflow **not inspected**. |
| SA | [Semantic Scholar API Overview](https://www.semanticscholar.org/product/api) | Public developer overview separates documentation, examples, status and key-request links. | API, key request and rate-limit claims not exercised. |
| EA | [Elicit API Help](https://support.elicit.com/en/articles/14757400-elicit-s-api) | Help describes API access requirements and directs developers to a key and separate documentation. | Signed-in developer workflow and API not tested. |
| GA | [Google Alerts Help](https://support.google.com/websearch/answer/4815696?hl=en) | Help lists topic, frequency and delivery options and describes editing and troubleshooting. | Alert creation and email delivery not inspected. |
| D | [DeepL Translator](https://www.deepl.com/en/translator) | Public HTML exposes separate source language, target language, source text and translation result labels. | No translation was submitted; responsive and keyboard operation not inspected. |
| GT | [Google Translate Written Words Help](https://support.google.com/translate/answer/6142478?hl=en&co=GENIE.Platform%3DDesktop) | Help documents selecting source/target language, entering text and copying output. | Documentation; actual translation and clipboard behavior not inspected. |

Access failures: the requested Pocket page returned a JavaScript client challenge; two initially tried Spotify support URLs and one Perplexity URL returned 404. They are **not inspected** and are not used as evidence. Vendor reports are not independent user research.

## Task Matrix

In the table, patterns are observations of the cited public text; the proposed Brintellio response is an inference and is conditional on approved contracts and real data. Each row uses two or more relevant products, not an assertion that an authenticated product screen was tested.

| Brintellio task / page group | References | Observed pattern and problem addressed | Brintellio response and differentiation |
| --- | --- | --- | --- |
| Understand offering, `/`, `/features`, `/pricing`, `/about` | F, S | Focused product explanation and a start action help orient a first-time visitor. | Explain the source-to-knowledge journey and truthful readiness; preserve Evidence Desk typography, not competitor layouts. |
| Privacy/terms, `/privacy`, `/terms` | PP, BP | Public policies identify scope and update date, helping readers orient in long documents. | Use approved document identity and section navigation only after legal review; do not copy another organization's wording. |
| Contact, `/contact` | PC, SC | Perplexity help distinguishes community questions from support; Spotify's support entry requires sign-in/JavaScript. | State whether a real channel exists; Spotify's post-login contact workflow remains not inspected. |
| Enter/recover, auth routes | G, SR | Distinct recovery cases and recovery next steps reduce dead ends. | Preserve safe return path; avoid account enumeration and unsupported recovery promises. |
| Shell/search and `/app` | N, NW | Documentation separates scoped search and named workspace orientation. | Compact task navigation, typed results and honest per-service status; no fabricated recent items. |
| Discover/digest/sources | F, B | Follow source collections and scan headline, section and recency. | Source, publication date and retrieval status accompany real entries; retain editorial reading density. |
| Topic/article | B, S | News metadata and in-context source detail support reading. | Keep original publication and evidence trail adjacent to the article, without invented text. |
| Research/verify | P, E | Answer-to-source links and explicitly described progress/iteration help check a result. | Show claim evidence, source provenance and uncertainty separately; do not imply independent verification without it. |
| Documents/reader | Z, S | Reader context, navigation and inline source details reduce context switching. | Document identity, page/locator and accessible alternatives stay connected to the original file. |
| Assistant | NL, E | Both describe answers grounded in selected sources or saved context. | Clearly name actual selected material and its citations; no source-less answer presented as grounded. |
| Listen | SP, NL | Spotify documents discover-to-play controls; NotebookLM describes source-based audio. | Provide accessible playback only for an actual playable asset; link to its source, do not imply generation exists. |
| Library/collections/notes | R, ZC | Collections and tags give an organizational model; an unsorted inbox avoids forced classification. | Preserve original source identity and citation metadata; storage contract governs available organization. |
| Workspace/projects | NW, E | Named work contexts and saved research context orient ongoing work. | Keep current personal workspace/project semantics; do not imply teams or cross-feature project linking. |
| Alerts | GA, F | Google help describes a topic and delivery options; Feedly describes following sources. | Show alert delivery state only when returned by a verified alert service; no invented notification history. |
| Translate | D, GT | Public labels and documentation distinguish source language, target language, input and output. | Preserve original text and its source trail; no implied translation provider. |
| Settings/account | G, NW | Account recovery and clear workspace context have explicit help paths. | Separate local theme from account persistence and label unavailable security/account functions. |
| Developer | SA, EA | Public API pages separate developer documentation, access and key information from reading workflows. | Put developer routes outside core navigation and mark unapproved API functionality planned. |

## Cognitive Walkthrough

This is a source-and-document walkthrough, not external user testing or a fresh browser assessment. Task success is an intended future outcome, not an observed current completion.

| Task | Intended path and decision point | Evidence / risk |
| --- | --- | --- |
| Find an item and inspect its origin | Discover -> choose source item -> read source/date -> open original. | F/B describe scan and source organization; Brintellio's matching service is unverified. Source/date may be absent and must be labeled. |
| Trace an answer to evidence | Research -> submit -> inspect status -> open citation -> return to task. | P/E describe citation and progress; no live Brintellio task or citation was run. |
| Ground a document question | Documents -> select a ready file -> ask -> open cited location. | Z/NL describe document context; upload, parsing and assistant contracts are unverified. |
| Save and return | Item -> save to library -> select collection -> reopen. | R/ZC describe collection organization; Brintellio persistence is unverified. |
| Listen and return to source | Listen -> select actual asset -> play/pause -> open associated source if supplied. | SP/NL describe playback and source audio; no Brintellio audio asset was tested. |
| Resume after sign-in | Open deep link -> sign in -> return to exact permitted destination. | G/SR describe recovery paths; Brintellio middleware preserves a path but its layout fallback can lose it. |

Click counts, elapsed time, competing interface error recovery and responsive/accessibility quality are **not measured**. Future acceptance must record actual routes, viewport, state, screenshots, interaction outcomes and limitations; do not treat this ledger as final competitor-level proof.
