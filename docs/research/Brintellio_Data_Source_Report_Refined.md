---
title: "BRINTELLIO — বৈশ্বিক কন্টেন্ট, ডেটা ও Open API সোর্স স্ট্র্যাটেজি"
subtitle: "পরিমার্জিত গবেষণা ও বাস্তবায়ন নির্দেশিকা"
author: "Brintellio Project Research"
date: "১৫ ডিসেম্বর ২০২৬"
lang: "bn-BD"
---

**উদ্দেশ্য:** Brintellio-র News Discovery, Research Intelligence, Knowledge Graph, Public Data, Archive এবং Document Intelligence ফিচারের জন্য সম্ভাব্য ফ্রি/ওপেন সোর্স, API, কন্টেন্টের গভীরতা, সীমাবদ্ধতা এবং ইন্টিগ্রেশন অগ্রাধিকার এক জায়গায় সাজানো।

### এই সংস্করণ কীভাবে ব্যবহার করবেন

- এই নথিটি সরবরাহ করা গবেষণা-ফাইলের তথ্য পুনর্বিন্যাস, ভাষাগত পরিমার্জন এবং সিদ্ধান্তভিত্তিক শ্রেণিবিন্যাস করে তৈরি।
- API-র মূল্য, কোটা, লাইসেন্স, নীতিমালা, কভারেজ ও চালু থাকার অবস্থা **এই সম্পাদনার সময় নতুন করে লাইভ যাচাই করা হয়নি**। এগুলো মূল গবেষণা-ফাইলের ১৫ ডিসেম্বর ২০২৬ তারিখের তথ্য হিসেবে বিবেচনা করুন।
- মূল নথিতে যেসব তথ্য “যাচাই করা হয়নি”, “প্রস্তাবিত” বা “শর্তসাপেক্ষ” বলা হয়েছে, সেগুলো এখানে নিশ্চিত তথ্য হিসেবে উপস্থাপন করা হয়নি।
- “ফ্রি API”, “ওপেন ডেটা” এবং “কন্টেন্ট পুনঃপ্রকাশের অনুমতি” এক বিষয় নয়। প্রতিটি আইটেমের লাইসেন্স ও Terms of Service আলাদাভাবে যাচাই করতে হবে।
- মেশিন-রিডেবল Provider Registry আলাদা JSON ফাইলে দেওয়া হয়েছে: `Brintellio_Provider_Registry.json`।

---

# ১. নির্বাহী সারাংশ ও মূল সিদ্ধান্ত

Brintellio-র জন্য একটি “সুপার API” খোঁজার চেয়ে কয়েকটি পরিপূরক সোর্সকে একটি সাধারণ ডেটা মডেলের মাধ্যমে যুক্ত করা অধিক বাস্তবসম্মত। একটি সোর্স নিউজ আবিষ্কার করতে পারে, অন্যটি গবেষণাপত্রের মেটাডেটা দিতে পারে, আরেকটি ওপেন-অ্যাক্সেস PDF দিতে পারে, এবং সরকারি API পরিসংখ্যান সরবরাহ করতে পারে। কোনো একক সোর্স সব চাহিদা পূরণ করবে না।

## ১.১ প্রথম রিলিজের জন্য প্রস্তাবিত সোর্স

| কাজ | প্রথম পছন্দ | কেন | প্রধান সীমাবদ্ধতা |
|---|---|---|---|
| বৈশ্বিক নিউজ ডিসকভারি | GDELT DOC 2.0 | কী-বিহীন গ্লোবাল নিউজ সার্চ ও মেটাডেটা | API ফলাফলে Full-text নয়, মূলত metadata + URL; 429 হতে পারে |
| বাংলা/বাংলাদেশি নিউজ | BBC Bangla RSS, Jago News 24 RSS | কম খরচে শিরোনাম, স্নিপেট ও লিংক | RSS-এ Full-text নেই; কপিরাইট প্রযোজ্য |
| Academic discovery | OpenAlex + Crossref | কাজ/লেখক/DOI/রেফারেন্স মেটাডেটা; OA লোকেশন খোঁজার সুযোগ | OpenAlex-এর বাজেট সীমা; Crossref Full-text দেয় না |
| Public statistics | World Bank API | দেশভিত্তিক দীর্ঘমেয়াদি সূচক | সূচকভেদে আপডেটের সময় আলাদা |
| Knowledge graph | Wikidata SPARQL | ব্যক্তি, প্রতিষ্ঠান, স্থান ও ধারণার স্ট্রাকচার্ড তথ্য | কোয়েরি সীমা ও User-Agent নীতি মানতে হবে |
| Health research | Europe PMC | Life sciences মেটাডেটা ও OA Full-text subset | বিষয়ক্ষেত্র Life Sciences-কেন্দ্রিক |

**ন্যূনতম প্রথম-রিলিজ স্ট্যাক:** GDELT + BBC Bangla RSS + Jago News 24 RSS + World Bank + OpenAlex + Crossref + Wikidata। Europe PMC-কে Research/Health মডিউল তৈরির সময় পরবর্তী ধাপে যুক্ত করা যায়।

## ১.২ পরে যুক্ত করার মতো সোর্স

- **Europe PMC:** Life Sciences গবেষণা ও ওপেন-অ্যাক্সেস Full-text-এর জন্য।
- **Internet Archive:** ঐতিহাসিক ওয়েব, বই, টেক্সট ও আর্কাইভ সার্চের জন্য; প্রতিটি আইটেমের লাইসেন্স পরীক্ষা আবশ্যক।
- **BanglaJOL:** বাংলাদেশি একাডেমিক জার্নালের জন্য; প্রতিটি জার্নালের লাইসেন্স ও অ্যাক্সেস আলাদা হতে পারে।
- **WHO GHO:** স্বাস্থ্য পরিসংখ্যানের জন্য; CC BY-NC-SA 3.0 IGO লাইসেন্সের কারণে বাণিজ্যিক ব্যবহারের আগে আইনি পর্যালোচনা প্রয়োজন।
- **SEC EDGAR:** মার্কিন পাবলিক কোম্পানির ফাইলিং ও ফিন্যান্সিয়াল ডেটার জন্য।
- **নিজস্ব Nominatim:** বড় পরিসরের জিওকোডিং প্রয়োজন হলে; পাবলিক সার্ভারের ওপর নির্ভর না করে নিজস্ব ইনস্ট্যান্স চালানো উচিত।

## ১.৩ প্রথম রিলিজে এড়িয়ে চলা বা শর্তযুক্ত রাখা উচিত

| সোর্স/সার্ভিস | সিদ্ধান্ত | কারণ |
|---|---|---|
| NewsAPI.org Developer plan | প্রোডাকশনে নয় | মূল গবেষণা অনুযায়ী ফ্রি প্ল্যান ডেভেলপমেন্ট/টেস্টিংয়ের জন্য; Production নিষিদ্ধ |
| Open-Meteo free tier | বাণিজ্যিক অ্যাপে নয় | মূল গবেষণা অনুযায়ী ফ্রি ব্যবহারে Non-commercial সীমা রয়েছে |
| Public Nominatim server | বড় পরিসরে নয় | কঠোর ব্যবহার নীতি; bulk geocoding ও reselling সীমিত/নিষিদ্ধ |
| WHO GHO | আইনি পর্যালোচনা ছাড়া নয় | CC BY-NC-SA 3.0 IGO লাইসেন্স |
| Reuters/AP Full-text feed | ফ্রি অফিসিয়াল Full-text ধরে নেওয়া যাবে না | মূল গবেষণায় অফিসিয়াল পাবলিক RSS/Full-text সীমাবদ্ধতার কথা বলা হয়েছে; পুনরায় যাচাই দরকার |
| BBS Microdata API | এখনই নির্ভরতা নয় | মূল গবেষণায় পোর্টালটি প্রস্তাবিত/উন্নয়নাধীন বলা হয়েছে |
| TheSportsDB, Bangladesh Bank API, DSE API | যাচাই-পরবর্তী | লাইসেন্স/কভারেজ/অফিসিয়াল API অবস্থা নিশ্চিত নয় |

## ১.৪ Brintellio-র জন্য চারটি বাধ্যতামূলক নীতি

1. **Source transparency:** প্রতিটি কন্টেন্টের পাশে সোর্স, প্রকাশের তারিখ, কন্টেন্টের ধরন এবং মূল URL দেখাতে হবে।
2. **Content completeness honesty:** Metadata, snippet, abstract ও Full-text-কে আলাদা করে দেখাতে হবে।
3. **License-aware access:** অনুমতি ছাড়া কন্টেন্ট সংরক্ষণ বা পুনঃপ্রকাশ করা যাবে না।
4. **Verification honesty:** AI-এর অনুমানকে যাচাইকৃত সত্য হিসেবে দেখানো যাবে না; অমিল বা অনিশ্চয়তা UI-তে স্পষ্ট করতে হবে।

---

# ২. সোর্স ডিরেক্টরি — ক্যাটাগরি অনুযায়ী

## ২.১ বৈশ্বিক নিউজ ও সাংবাদিকতা

| সোর্স | ধরন | অ্যাক্সেস | কী পাওয়া যায় | সীমাবদ্ধতা |
|---|---|---|---|---|
| **GDELT DOC 2.0 API** | Public API | ফ্রি, কী-বিহীন | সার্চ রেজাল্টের metadata, title, URL, date/domain/language | Full-text API response নয়; ArtList-এ সাম্প্রতিক সময়সীমা; 429 হতে পারে |
| **BBC World Service RSS** | Official RSS | ফ্রি | শিরোনাম, সীমিত snippet, link | Full-text নয়; BBC কভারেজে সীমিত |
| **Jago News 24 RSS** | Official RSS | ফ্রি | শিরোনাম ও link | Full-text নয়; বাংলাদেশি নিউজে সীমিত |
| **Google News RSS (site filter)** | পরোক্ষ RSS | ফ্রি | Reuters/AP-সহ নির্দিষ্ট সাইটের শিরোনাম ও link পাওয়া যেতে পারে | অফিসিয়াল Reuters/AP feed নয়; Google redirect; Full-text নয় |
| **NewsAPI.org** | API free tier | Developer/test সীমিত | headline, description, URL | মূল গবেষণা অনুযায়ী ১০০ req/day, ২৪ ঘণ্টা delay, Production নিষিদ্ধ |

**নীতি:** GDELT-কে discovery/indexing layer হিসেবে ধরুন, publisher-hosted article text-এর বিকল্প হিসেবে নয়। RSS থেকে পাওয়া তথ্যও কপিরাইটমুক্ত নয়।

## ২.২ RSS, Atom ও ওপেন পাবলিশিং

RSS Brintellio-র কম খরচের ingestion channel হতে পারে। তবে প্রতিটি publisher-এর RSS Terms এবং কন্টেন্ট পুনঃব্যবহারের অনুমতি আলাদা। ফিড খোঁজার সময় অফিসিয়াল ওয়েবসাইটের `/feed`, `/rss`, `/rss.xml` এবং HTML-এর `<link rel="alternate" type="application/rss+xml">` ব্যবহার করা যেতে পারে।

প্রতিটি feed-এর `ETag`, `Last-Modified`, `lastBuildDate`, `pubDate` এবং item count সংরক্ষণ করুন। এতে অপ্রয়োজনীয় পুনরায় ডাউনলোড কমবে এবং feed update frequency বোঝা যাবে।

## ২.৩ একাডেমিক পেপার ও স্কলারলি রিসার্চ

| সোর্স | অ্যাক্সেস | Full-text? | কী লাগে | সীমাবদ্ধতা |
|---|---|---|---|---|
| **OpenAlex** | ফ্রি অ্যাকাউন্ট; মূল গবেষণায় $১/দিন বাজেট উল্লেখ | মূল গবেষণায় ৬ কোটি+ OA works-এর PDF/TEI XML coverage উল্লেখ | API key; ইমেইল ভেরিফিকেশন | বাজেট শেষ হলে সীমা/429; Full-text ডাউনলোড বাজেট ব্যবহার করে; কাজভেদে OA |
| **Crossref REST API** | ফ্রি, কী-বিহীন | না; metadata, abstract (যদি জমা থাকে), references | কী নেই; `mailto` দিয়ে polite pool ব্যবহার | Full-text দেয় না; মূল গবেষণায় ২০২৫-১২-০১ থেকে rate-limit পরিবর্তনের কথা উল্লেখ |
| **Europe PMC** | ফ্রি, কী-বিহীন | OA subset-এ হ্যাঁ | কী নেই | Life Sciences-কেন্দ্রিক; মূল গবেষণায় `pageSize` সর্বোচ্চ ১,০০০ উল্লেখ |
| **Semantic Scholar** | ফ্রি | মূলত metadata/abstract | API key ঐচ্ছিক | মূল গবেষণায় প্রায় ১ req/s rate limit; shared pool-এ 429 হতে পারে |
| **PubMed E-utilities** | ফ্রি | citation/abstract; PMC OA আলাদা | মূল গবেষণায় কী ছাড়া ৩ req/s, free key-তে ১০ req/s উল্লেখ | Full-text-এর জন্য PMC/Europe PMC ব্যবহার করতে হবে |
| **BanglaJOL** | ফ্রি ওয়েব অ্যাক্সেস; জার্নালভেদে | অনেক জার্নালে PDF | ওয়েব; API/OAI-PMH অবস্থা যাচাই প্রয়োজন | প্রতিটি জার্নালের লাইসেন্স আলাদা |

**প্রস্তাবিত সমন্বয়:** Crossref থেকে DOI/মেটাডেটা/রেফারেন্স, OpenAlex থেকে OA location/PDF সম্ভাবনা, Europe PMC থেকে Life Sciences Full-text। Citation Assistant-এ DOI বা Crossref record ছাড়া উদ্ধৃতি তৈরি করে সত্য বলে দেখানো যাবে না।

## ২.৪ সরকারি রেকর্ড ও অফিসিয়াল পরিসংখ্যান

| সোর্স | API | অ্যাক্সেস | কভারেজ/ডেটা | সতর্কতা |
|---|---|---|---|---|
| **World Bank Indicators API** | `api.worldbank.org/v2` | ফ্রি, কী-বিহীন | মূল গবেষণায় ২৬৬টি দেশ/অঞ্চল এবং দীর্ঘ টাইম সিরিজ উল্লেখ | সূচকভেদে বছর ও আপডেট আলাদা; metadata/data license আলাদা করে দেখুন |
| **WHO GHO OData API** | `ghoapi.azureedge.net/api` | ফ্রি, কী-বিহীন | মূল গবেষণায় ১৯৪ সদস্য রাষ্ট্র ও ২০০০+ স্বাস্থ্য সূচক উল্লেখ | এক indicator প্রতি request; bulk সীমাবদ্ধতা; CC BY-NC-SA 3.0 IGO |
| **data.gov.bd** | অস্পষ্ট/সীমিত | ফ্রি ডেটাসেট | বাংলাদেশ সরকারি ডেটা | API coverage ও freshness অনিশ্চিত; CSV ingestion লাগতে পারে |
| **BBS** | প্রস্তাবিত API/পোর্টাল | এখনো কার্যকর বলে ধরে নেওয়া যাবে না | জনসংখ্যা, কৃষি, অর্থনীতি | মূল গবেষণায় ভবিষ্যৎ মাইক্রোডেটা পোর্টালের পরিকল্পনার কথা আছে; status পুনরায় যাচাই দরকার |

## ২.৫ বিজ্ঞান, প্রযুক্তি ও মহাকাশ

NASA Open APIs, ESA, CERN Open Data, USGS এবং NOAA সম্ভাব্য সোর্স। মূল গবেষণায় কিছু API ফ্রি/কী-বিহীন হওয়ার কথা বলা হয়েছে, তবে বিস্তারিত endpoint, quota, license ও commercial terms যাচাই করা হয়নি। তাই এগুলোকে **Candidate — Not Verified** হিসেবে Provider Registry-তে রাখুন; যাচাই ছাড়া Core dependency বানাবেন না।

## ২.৬ ইতিহাস, সংস্কৃতি, বই ও আর্কাইভ

| সোর্স | অ্যাক্সেস | কী পাওয়া যায় | পুনঃব্যবহারের শর্ত |
|---|---|---|---|
| **Internet Archive** | ফ্রি, কী-বিহীন | Advanced Search, item metadata, Wayback, কিছু text/Full-text | প্রতিটি আইটেমের `licenseurl`/লাইসেন্স আলাদা করে যাচাই করতে হবে |
| **Europeana** | ফ্রি; registration প্রয়োজন | সার্চ, fetch ও display API | PD, CC0, CC BY, CC BY-SA ইত্যাদি license label অনুসরণ করতে হবে |
| **DPLA** | ফ্রি API key | `/v2/items` | বাণিজ্যিক ব্যবহারের অনুমতি মূল গবেষণায় নিশ্চিত নয় |
| **Wikidata SPARQL** | ফ্রি, কী-বিহীন | Knowledge graph; multilingual labels/descriptions | User-Agent ও query limits মানতে হবে; ডেটা CC0 হিসেবে উল্লেখিত |

## ২.৭ অর্থনীতি, ফিন্যান্স ও ব্যবসায়িক ইন্টেলিজেন্স

**SEC EDGAR** মার্কিন পাবলিক কোম্পানির ফাইলিং, Full-text search এবং XBRL financial facts-এর জন্য সম্ভাব্য গুরুত্বপূর্ণ সোর্স। মূল গবেষণায় কী-বিহীন অ্যাক্সেস, User-Agent বাধ্যতামূলক এবং ১০ req/s সীমার কথা বলা হয়েছে। বাংলাদেশের Bangladesh Bank ও Dhaka Stock Exchange-এর অফিসিয়াল API আছে কি না, তা মূল নথিতে **যাচাই করা হয়নি**।

## ২.৮ আবহাওয়া, জলবায়ু ও পরিবেশ

| সোর্স | অ্যাক্সেস | বাণিজ্যিক ব্যবহার | নোট |
|---|---|---|---|
| **Open-Meteo** | Free tier; মূল গবেষণায় key ছাড়াই | মূল গবেষণা অনুযায়ী ফ্রি টিয়ার non-commercial | Commercial use হলে বর্তমান paid plan/terms যাচাই করুন |
| **NOAA / USGS** | endpoint-ভেদে ফ্রি; কিছু ক্ষেত্রে token | নির্দিষ্ট সরকারি ডেটায় সাধারণত উন্মুক্ততা থাকতে পারে | প্রতিটি endpoint-এর terms ও quota আলাদা করে যাচাই আবশ্যক |

## ২.৯ ভূগোল, মানচিত্র ও জিও-স্পেশিয়াল

OpenStreetMap ডেটা ODbL শর্তে ব্যবহারযোগ্য হতে পারে, তবে attribution এবং share-alike শর্ত মানতে হবে। **Public Nominatim**-এ সর্বোচ্চ প্রায় ১ req/s, bulk geocoding ও reselling-সংক্রান্ত কঠোর নীতি রয়েছে বলে মূল গবেষণায় উল্লেখ করা হয়েছে। Production workload-এর জন্য self-hosted Nominatim বা নীতিসম্মত provider বেছে নিন। `tile.openstreetmap.org`-কেও বিনা সীমায় Production tile service ধরে নেওয়া যাবে না।

## ২.১০ ক্রীড়া, বিনোদন ও সংস্কৃতি

- **TheSportsDB:** Free tier আছে বলে মূল গবেষণায় উল্লেখ, কিন্তু ডেটার completeness ও license **যাচাই করা হয়নি**।
- **Wikidata:** খেলোয়াড়, দল, টুর্নামেন্টের কিছু structured data পাওয়া যেতে পারে; Live scores-এর বিকল্প নয়।
- **Opta / Stats Perform:** বাণিজ্যিক sports data-এর উদাহরণ; paid service হিসেবে উল্লেখিত।

ফ্রি ও স্থিতিশীল Live Sports API-কে এই গবেষণায় দুর্বল কভারেজের ক্ষেত্র হিসেবে চিহ্নিত করা হয়েছে।

## ২.১১ স্বাস্থ্য, শিক্ষা ও পাবলিক নলেজ

WHO GHO, Europe PMC, PubMed/PMC, ClinicalTrials.gov API এবং UNESCO UIS API সম্ভাব্য সোর্স। তবে মূল গবেষণায় ClinicalTrials.gov ও UNESCO UIS-এর নির্দিষ্ট endpoint/terms বিস্তারিত যাচাই করা হয়নি। এই সোর্সগুলো Brintellio-তে পাবলিক স্বাস্থ্যতথ্য ও গবেষণার জন্য; ব্যক্তিগত রোগনির্ণয় বা চিকিৎসা-পরামর্শ দেওয়ার ভিত্তি হিসেবে নয়।

## ২.১২ Dataset, Knowledge Graph ও Web Discovery

| সোর্স | অ্যাক্সেস | সম্ভাব্য ব্যবহার | সতর্কতা |
|---|---|---|---|
| **Wikidata** | ফ্রি SPARQL | Knowledge graph, entity resolution | query rate ও timeout সীমা |
| **Hugging Face Hub API** | public data-তে সীমিত free access | Dataset/model discovery | প্রতিটি dataset/model-এর লাইসেন্স আলাদা; non-commercial শর্ত থাকতে পারে |
| **Zenodo** | ফ্রি API/OAI-PMH | গবেষণাপত্র ও dataset repository | item-specific license পরীক্ষা |
| **Kaggle Datasets** | ফ্রি অ্যাকাউন্ট/API key | Dataset discovery/download | প্রতিটি dataset-এর license আলাদা |

## ২.১৩ বাংলা কন্টেন্ট ও বাংলাদেশ অগ্রাধিকার

**প্রধান candidate:** BBC Bangla RSS, Jago News 24 RSS, BanglaJOL, GDELT-এর Bengali language filter এবং Wikidata/বাংলা Wikipedia। BBS-এর ভবিষ্যৎ microdata portal-কে active source হিসেবে গণ্য করা যাবে না যতক্ষণ না status পুনরায় যাচাই হচ্ছে। বাংলা অনুবাদে পাওয়া কন্টেন্টকে “মূল বাংলা” হিসেবে চিহ্নিত করা যাবে না; `original_language` ও `display_language` আলাদা রাখতে হবে।

---

# ৩. কন্টেন্টের গভীরতা, লাইসেন্স ও ঐতিহাসিক কভারেজ

## ৩.১ Content completeness — UI-তে কী দেখাতে হবে

| সোর্স | সাধারণত কী পাওয়া যায় | Full-text অবস্থা | UI label |
|---|---|---|---|
| GDELT DOC 2.0 | metadata + URL | API response-এ নয় | `Metadata + Link` |
| BBC/Jago RSS | headline + সীমিত snippet + link | নয় | `Headline + Snippet` |
| OpenAlex | metadata + abstract/metadata fields + OA location | OA work হলে PDF/TEI পাওয়া যেতে পারে | `Abstract` / `Open-access full text` |
| Crossref | metadata + abstract (যদি জমা থাকে) + references + DOI | নয় | `Metadata / Abstract` |
| Europe PMC | metadata + abstract | OA subset-এ | `Open-access full text` বা `Abstract` |
| World Bank / WHO | structured statistical records | প্রচলিত article text নয় | `Structured data` |
| Internet Archive | item metadata ও indexed text | item/license-নির্ভর | `Archive text — license checked` |
| BanglaJOL | journal metadata; অনেক ক্ষেত্রে PDF | journal/license-নির্ভর | `Journal PDF — license checked` |

**অপরিবর্তনীয় নিয়ম:** Metadata বা snippet-কে Full-text বলা যাবে না। Full-text পাওয়া গেলেও সেটি সংরক্ষণ, প্রসেস বা পুনঃপ্রকাশের অনুমতি আলাদাভাবে যাচাই করতে হবে।

## ৩.২ Full-text সংগ্রহের নিরাপদ কৌশল

1. OpenAlex-এর OA PDF/TEI location ব্যবহার করুন, তবে প্রতিটি work-এর license আলাদা করে পরীক্ষা করুন।
2. Europe PMC-র OA subset ব্যবহার করুন এবং PMC identifier/লাইসেন্স যাচাই করুন।
3. Internet Archive ও BanglaJOL-এর প্রতিটি item/journal-এর লাইসেন্স অনুযায়ী ব্যবহার করুন।
4. ব্যবহারকারী-আপলোড করা PDF/ডকুমেন্টকে Document Chat ও PDF Reader-এর প্রধান Full-text input হিসেবে সমর্থন করুন।
5. Paywall, CAPTCHA বা access control bypass করবেন না; অনুমতি ছাড়া publisher site scrape করে স্থায়ীভাবে সংরক্ষণ করবেন না।
6. Full-text অনুমোদিত না হলে `Full-text unavailable — read at source` দেখিয়ে মূল URL-এ পাঠান।

## ৩.৩ Historical ও latest coverage

| সোর্স | সাম্প্রতিক আপডেট | ঐতিহাসিক কভারেজ | তারিখ সংক্রান্ত সতর্কতা |
|---|---|---|---|
| GDELT DOC 2.0 ArtList | প্রায় real-time discovery | ArtList-এর সাম্প্রতিক ৩ মাস; timeline ২০১৭-০১-০১ থেকে; মূল গবেষণায় Events/GKG files ২০১৫+ এবং GDELT v1 ১৯৭৯+ উল্লেখ | `seendate` ingestion/seen date; ঘটনা ঘটার তারিখ নয় |
| OpenAlex | দৈনিক/সাপ্তাহিক dataset update | বহু পুরনো scholarly work | `publication_date`/work-specific date |
| Crossref | চলমান metadata deposits | ২০০০-এর দশক থেকে বিস্তৃত; পুরনো record-ও আছে | `published` ও `created` আলাদা |
| Europe PMC | নিয়মিত | Life Sciences-এ দীর্ঘ ইতিহাস | `firstPublicationDate` |
| Internet Archive | item-ভিত্তিক | Wayback ১৯৯৬ থেকে; বই/টেক্সট আরও পুরনো হতে পারে | item-এর নিজস্ব date পরীক্ষা করুন |
| Wikidata | নিয়মিত/প্রায় real-time edit | ২০১২ থেকে; historical qualifier থাকতে পারে | point-in-time qualifier ব্যবহার করুন |
| BBC/Jago RSS | feed update অনুযায়ী | সাম্প্রতিক item window | `pubDate`; archive নয় |

### Brintellio-র তারিখ-ফিল্ড আলাদা রাখুন

- `event_date`: ঘটনাটি কখন ঘটেছে।
- `original_publication_date`: মূল প্রকাশের তারিখ।
- `last_updated_date`: publisher সর্বশেষ কখন আপডেট করেছে।
- `ingested_at`: Brintellio কখন রেকর্ডটি সংগ্রহ করেছে।
- `retrieval_timestamp`: API/সোর্স থেকে নির্দিষ্ট fetch কখন হয়েছে।

একটি পুরনো প্রতিবেদন আজ আপডেট হলে সেটিকে নতুন ঘটনা হিসেবে দেখাবেন না।

## ৩.৪ অঞ্চল ও ভাষাভিত্তিক কভারেজ

| অঞ্চল | নিউজ | সরকারি/পরিসংখ্যান | একাডেমিক/আর্কাইভ | প্রধান ফাঁক |
|---|---|---|---|---|
| বাংলাদেশ | BBC Bangla, Jago News, GDELT Bengali filter | BBS/data.gov.bd সীমিত বা status অনিশ্চিত | BanglaJOL, OpenAlex, Crossref, Internet Archive | স্থানীয় Full-text news API দুর্বল; BBS API নিশ্চিত নয় |
| দক্ষিণ এশিয়া | GDELT + জাতীয় RSS | World Bank + জাতীয় portal | OpenAlex/Crossref + Archive | স্থানীয় ভাষার news API সীমিত |
| দক্ষিণ-পূর্ব এশিয়া | GDELT + জাতীয় RSS | World Bank + জাতীয় portal | OpenAlex + Archive | স্থানীয় ভাষার free API সীমিত |
| মধ্যপ্রাচ্য | GDELT Arabic; Al Jazeera RSS status অনিশ্চিত | World Bank + জাতীয় পরিসংখ্যান | OpenAlex + Archive | Arabic Full-text free API দুর্লভ |
| ইউরোপ | GDELT, BBC, broadcaster RSS | Eurostat/World Bank | OpenAlex, Europe PMC, Europeana | Eurostat-এর বিস্তারিত যাচাই বাকি |
| উত্তর আমেরিকা | GDELT, BBC, NPR ইত্যাদি | World Bank, US government APIs, SEC EDGAR | OpenAlex, PubMed, DPLA, Archive | সোর্সভেদে license/terms আলাদা |
| লাতিন আমেরিকা | Spanish/Portuguese-এ GDELT + RSS | World Bank + জাতীয় পরিসংখ্যান | OpenAlex + Archive | স্থানীয় ভাষার news API সীমিত |
| আফ্রিকা | GDELT ও কিছু RSS | World Bank; AfDB status যাচাই বাকি | OpenAlex + Archive | বহু দেশে API ও ভাষাগত কভারেজ দুর্বল |
| ওশেনিয়া | GDELT; ABC Australia RSS status যাচাই বাকি | World Bank + জাতীয় পরিসংখ্যান | OpenAlex + Archive | RSS ও API coverage পুনরায় যাচাই প্রয়োজন |

**সবচেয়ে বড় কভারেজ ফাঁক:** দক্ষিণ এশিয়ার স্থানীয় ভাষার Full-text news, দেশভিত্তিক microdata, আফ্রিকা/লাতিন আমেরিকার স্থানীয় ভাষার নির্ভরযোগ্য feed, এবং free real-time sports/entertainment data।

---

# ৪. Free, Limited-free ও Paid শ্রেণিবিন্যাস

এই শ্রেণিগুলো বাছাইয়ের সুবিধার জন্য; এগুলো আইনি মতামত নয় এবং প্রতিটি dataset/item-এর লাইসেন্সকে প্রতিস্থাপন করে না।

| শ্রেণি | অর্থ | গবেষণায় উল্লেখিত উদাহরণ |
|---|---|---|
| **F0** | কী-বিহীন/মুক্ত অ্যাক্সেস; সাধারণ ব্যবহারের জন্য উন্মুক্ততার দাবি | GDELT, World Bank, Crossref, Europe PMC, Wikidata, Internet Archive (item license সাপেক্ষে) |
| **F1** | Free public API, কিন্তু ব্যবহার/লাইসেন্স/রেট-সীমা আছে | WHO GHO, PubMed, SEC EDGAR |
| **F2** | Free account/key বা budget/registration প্রয়োজন | OpenAlex, DPLA, Hugging Face Hub, Semantic Scholar |
| **F3** | Non-commercial/academic সীমাবদ্ধতা | Open-Meteo free tier; DPLA/WHO-র নির্দিষ্ট ব্যবহারে শর্ত |
| **F4** | Developer/test/trial সীমাবদ্ধ | NewsAPI.org Developer plan |
| **P** | Paid/commercial plan | Open-Meteo commercial, NewsAPI Business, OpenAlex annual plan, commercial news/sports APIs |
| **U** | অবস্থা/লাইসেন্স যথেষ্ট যাচাই হয়নি | নির্দিষ্ট NASA/ESA/USGS/NOAA endpoint, Bangladesh Bank/DSE API, TheSportsDB |

মূল গবেষণায় NewsAPI Developer plan-এর ১০০ req/day, ২৪ ঘণ্টা delay ও Production নিষেধাজ্ঞা; OpenAlex-এর $১/দিন free budget; Open-Meteo free tier-এর non-commercial শর্ত; এবং কিছু paid plan-এর মূল্য উল্লেখ করা হয়েছে। **মূল্য ও quota পরিবর্তনশীল—বাস্তবায়নের আগে অফিসিয়াল pricing/terms পুনরায় পরীক্ষা করুন।**

---

# ৫. Brintellio ফিচারের সঙ্গে সোর্স ম্যাপিং

নিচের ম্যাপিংটি কন্টেন্ট-সোর্সের দায়িত্ব এবং Brintellio-র নিজস্ব AI/processing দায়িত্বকে আলাদা করে।

## ৫.১ Discover — News, Topic ও Trend

| ফিচার | প্রাথমিক সোর্স | Brintellio-র নিজস্ব কাজ/সীমাবদ্ধতা |
|---|---|---|
| News Discovery | GDELT, BBC RSS, Jago RSS | ranking, language/topic filters; GDELT/RSS Full-text নয় |
| Smart News Aggregation | GDELT + RSS | canonical URL, duplicate detection, event clustering নিজস্ব কাজ |
| Personalized News Feed | GDELT + RSS | user profile, preference, relevance ranking নিজস্ব কাজ |
| Topic/Keyword Monitoring | GDELT + OpenAlex; Crossref সহায়ক | scheduler, alert rules, budget/rate controls |
| Trend Discovery | GDELT Timeline + Wikidata | time-series analysis ও topic normalization |
| Web/Source Discovery | Wikidata + Internet Archive | source graph, source reputation ও discovery UX |
| Timeline/Event Intelligence | GDELT Events/GKG files + Wikidata | ingest, event-date normalization; historical feed আলাদাভাবে পরিকল্পনা |

## ৫.২ Understand — Reading, Summarization ও Research

| ফিচার | প্রাথমিক সোর্স | Brintellio-র নিজস্ব কাজ/সীমাবদ্ধতা |
|---|---|---|
| Article Reader | GDELT URL + publisher RSS | link-out; অনুমতি ছাড়া article scrape/store নয় |
| Summarizer / Explainer | OA OpenAlex/Europe PMC + user documents | AI processing; source citations ও coverage caveat দেখাতে হবে |
| Article Comparison | GDELT + OpenAlex/Crossref | multi-source cluster, comparable claims ও dates |
| Research Assistant | OpenAlex + Crossref + Europe PMC | retrieval, source ranking, citation validation |
| Academic Paper Intelligence | OpenAlex + Crossref; Europe PMC/PubMed | DOI, author, abstract, OA status normalization |
| Literature Review | OpenAlex + Crossref + Europe PMC | reference graph, inclusion/exclusion log, source traceability |
| Citation Assistant | Crossref + OpenAlex | DOI-backed metadata ছাড়া citation উদ্ভাবন নয় |
| Claim/Fact-check support | GDELT + World Bank/WHO + Wikidata | claim extraction, evidence comparison; AI inference-কে verified বলা যাবে না |
| Multiple Perspective Analysis | GDELT + RSS | একই ঘটনার বিভিন্ন publisher group করা; Full-text availability সীমিত |
| Misinformation Awareness | GDELT + Wikidata + source-quality framework | provenance ও uncertainty display; একক API দিয়ে misinformation নির্ধারণ নয় |

## ৫.৩ Documents, Voice, Library ও Workflow

| ফিচার | প্রয়োজনীয় input/service | Brintellio-র নিজস্ব কাজ |
|---|---|---|
| Content Extraction | user documents + licensed OA PDFs | secure parsing, MIME validation, malware scanning |
| PDF Reader / Document Chat | user uploads; licensed OA documents | OCR/parse, chunking, retrieval, page references |
| Document Intelligence / Report Intelligence | user docs + World Bank/WHO structured data | chart/table extraction, structured analysis, citations |
| Document Comparison | user uploads + OA documents | version and section comparison |
| Text-to-Speech | TTS engine | content API নয়; voice service/engine আলাদা |
| Audio Briefing / Summary / Podcast | GDELT/OpenAlex metadata + TTS | audio pipeline, permissions, transcript & source links |
| Personal Knowledge Library | user uploads, notes, highlights | access control, search, sync, retention |
| Personal Knowledge Assistant | user documents + Wikidata | retrieval grounded in user-owned data and source refs |
| Notes & Highlights / History | Brintellio database | app-native storage and user controls |
| Notifications / Daily Digest | GDELT + RSS + OpenAlex | scheduler, preferences, delivery and unsubscribe |
| Deep Research | OpenAlex + Crossref + World Bank + Wikidata + Europe PMC | multi-source orchestration, source ledger, research trace |
| Translation / Accessibility | AI/infra layer | language detection, translation provenance, TTS and UI accessibility |
| Export / Sharing / Browser / Email Integration | Brintellio app + user-authorized services | permissions, export formats, connector security |
| Brintellio API / Team Workspace | Brintellio platform | authentication, rate limits, tenant isolation and audit logs |

**গুরুত্বপূর্ণ:** Summarization, translation, TTS, document chat, personalized feed, classification এবং workspace কোনো external content API সরাসরি “দিয়ে দেয়” না। API কাঁচামাল/metadata/data দেয়; Brintellio-র নিজস্ব AI ও product layer সেগুলো ব্যবহার করে।

---

# ৬. API Access Guide — ব্যবহারযোগ্য উদাহরণ

নিচের উদাহরণগুলো মূল গবেষণা-ফাইল থেকে গুছিয়ে দেওয়া। Production ব্যবহারের আগে বর্তমান API documentation ও endpoint response পরীক্ষা করুন। API key কখনো frontend bundle বা source control-এ রাখবেন না।

## ৬.১ GDELT DOC 2.0

- Website: `https://www.gdeltproject.org/`
- Auth: account/API key প্রয়োজন নেই বলে মূল গবেষণায় উল্লেখ।
- গুরুত্বপূর্ণ parameter: `query`, `mode`, `format`, `maxrecords` (মূল নথিতে সর্বোচ্চ ২৫০), `timespan`, `startdatetime`, `enddatetime`।
- উদাহরণ:

```bash
curl "https://api.gdeltproject.org/api/v2/doc/doc?query=%22open%20source%22%20sourcelang:english&mode=artlist&maxrecords=10&format=json&timespan=1d"
```

**ইন্টিগ্রেশন নোট:** HTTP status-এর পাশাপাশি `Content-Type` যাচাই করুন। HTTP 200 হলেও response HTML/text error হতে পারে। 429 এলে exponential backoff ও jitter ব্যবহার করুন; `Retry-After` অনুপস্থিত ধরে fallback রাখুন। GDELT API result-কে metadata + URL হিসেবে ধরুন, Full-text হিসেবে নয়।

## ৬.২ OpenAlex

- Website: `https://openalex.org/`
- Signup: `https://openalex.org/signup`
- API key page: `https://openalex.org/settings/api-key`
- Auth: free account/key; মূল গবেষণায় $১/দিন free API budget উল্লেখ।
- `.env` উদাহরণ: `OPENALEX_API_KEY=YOUR_API_KEY`
- উদাহরণ:

```bash
curl "https://api.openalex.org/works?search=climate%20change%20bangladesh&per-page=10&api_key=YOUR_API_KEY"
```

**ইন্টিগ্রেশন নোট:** `results`, `id`, `doi`, `title`, `publication_year`, `open_access`, `primary_location` ইত্যাদি field ব্যবহার করা যেতে পারে। OA PDF/TEI download-এ budget ব্যবহার হতে পারে; budget counter রাখুন এবং সীমা শেষ হলে metadata-only fallback দিন।

## ৬.৩ Crossref REST API

- Website: `https://www.crossref.org/`
- Auth: API key প্রয়োজন নেই; `mailto` ব্যবহার করে polite pool-এ যুক্ত হওয়ার পরামর্শ দেওয়া হয়েছে।
- উদাহরণ:

```bash
curl "https://api.crossref.org/works?query=CRISPR+gene+therapy&filter=from-pub-date:2024-01-01,type:journal-article,has-abstract:true&rows=5&sort=published&order=desc&mailto=you@example.com"
```

**ইন্টিগ্রেশন নোট:** Crossref metadata, DOI, references ও abstract (যদি জমা থাকে) দিতে পারে; Full-text নয়। OpenAlex-এর OA location-এর সঙ্গে মেলান।

## ৬.৪ Europe PMC

- Base URL: `https://www.ebi.ac.uk/europepmc/webservices/rest`
- Auth: মূল গবেষণা অনুযায়ী কী/রেজিস্ট্রেশন লাগে না।
- উদাহরণ:

```bash
curl "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=Doudna%20J&format=json&pageSize=25&resultType=core"
```

**ইন্টিগ্রেশন নোট:** `resultType=core`-এ বিস্তৃত metadata পাওয়া যায়। OA Full-text-এর জন্য সংশ্লিষ্ট PMC ID ও fullTextXML endpoint ব্যবহার করা যায়; প্রতিটি record-এর license যাচাই করুন।

## ৬.৫ World Bank Indicators API

- Base URL: `https://api.worldbank.org/v2`
- Auth: কী প্রয়োজন নেই বলে মূল গবেষণায় উল্লেখ।
- উদাহরণ:

```bash
curl "https://api.worldbank.org/v2/country/BGD/indicator/SP.POP.TOTL?format=json&date=2015:2024&per_page=100"
```

বাংলাদেশের `BGD` country code ব্যবহার করে জনসংখ্যা সূচকের ২০১৫–২০২৪ ডেটা চাওয়া হয়েছে। Pagination ও missing observation handle করুন।

## ৬.৬ WHO GHO OData API

- Base URL: `https://ghoapi.azureedge.net/api`
- Auth: মূল গবেষণা অনুযায়ী API key প্রয়োজন নেই।
- উদাহরণ:

```bash
curl "https://ghoapi.azureedge.net/api/WHOSIS_000001?$filter=SpatialDim eq 'BGD'"
```

**ইন্টিগ্রেশন নোট:** মূল নথিতে প্রতি indicator আলাদা call এবং bulk সীমাবদ্ধতার কথা বলা হয়েছে। লাইসেন্স CC BY-NC-SA 3.0 IGO হিসেবে উল্লেখ—commercial product-এ ব্যবহারের আগে legal review দরকার।

## ৬.৭ Internet Archive

- Search endpoint: `https://archive.org/advancedsearch.php`
- Auth: সাধারণ search-এর জন্য কী প্রয়োজন নেই বলে মূল গবেষণায় উল্লেখ।
- উদাহরণ:

```bash
curl "https://archive.org/advancedsearch.php?q=title:(bangladesh)+AND+mediatype:texts&fl[]=identifier&fl[]=title&fl[]=licenseurl&rows=20&output=json"
```

**ইন্টিগ্রেশন নোট:** `licenseurl` বা item-level license পরীক্ষা করুন। License অনুপস্থিত/অস্পষ্ট হলে Full-text download/republication অনুমোদিত ধরে নেবেন না।

## ৬.৮ Wikidata SPARQL

- Endpoint: `https://query.wikidata.org/sparql`
- Auth: key নেই; অর্থপূর্ণ `User-Agent` পাঠাতে হবে।
- মূল গবেষণায় উল্লেখিত সীমা: প্রতি মিনিটে সর্বোচ্চ ৩০ query, ৬০ সেকেন্ড timeout এবং প্রতি IP-তে ৫ parallel query।
- উদাহরণ:

```sparql
SELECT ?item ?itemLabel WHERE {
  ?item wdt:P31 wd:Q6256 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "bn,en". }
}
LIMIT 10
```

**ইন্টিগ্রেশন নোট:** Entity resolution, canonical identifiers ও multilingual labels-এর জন্য ব্যবহার করুন। Wikidata-কে live news বা authoritative fact-check service হিসেবে বিবেচনা করবেন না।

## ৬.৯ OpenStreetMap Nominatim

Public Nominatim কেবল সীমিত, non-bulk interactive geocoding-এর জন্য ব্যবহারযোগ্য বলে মূল গবেষণায় উল্লেখ। Production workload-এর জন্য self-hosted instance বা terms-সম্মত paid provider বিবেচনা করুন। ODbL attribution/share-alike শর্ত মানুন।

---

# ৭. প্রস্তাবিত Integration Architecture

**প্রস্তাব:** একটি modular monolithic backend + provider adapters + scheduled workers। প্রথম রিলিজে microservices-এর জটিলতা প্রয়োজন নেই।

```text
[Provider Registry]
        |
        v
[Scheduler / Cron]
        |
        v
[Ingestion Workers]
  |-- GDELT Adapter
  |-- RSS Adapter
  |-- OpenAlex Adapter
  |-- Crossref Adapter
  |-- Europe PMC Adapter
  |-- World Bank Adapter
  |-- WHO Adapter
        |
        v
[Normalizer]
        |
        v
[Canonical Record]
        |
        +--> [Deduplication + Event Clustering]
        |
        v
[PostgreSQL + JSONB]
        |
        +--> [PostgreSQL FTS / optional Meilisearch]
        |
        v
[License & Full-text Access Gate]
        |
        v
[Brintellio API / UI]
```

## ৭.১ মূল উপাদান ও দায়িত্ব

1. **Provider Registry:** `provider_id`, base URL, auth type, license, quota, status, last verification date ও adapter configuration রাখুন।
2. **Credential Manager:** API key `.env`/secret manager-এ রাখুন; frontend বা Git history-তে নয়।
3. **Ingestion Adapters:** প্রতিটি provider-এর জন্য পৃথক adapter; provider-specific response canonical schema-তে normalize করুন।
4. **Rate-limit manager:** per-provider token bucket, backoff, jitter ও retry policy। GDELT-এর অপ্রকাশিত rate-limit থাকায় conservative polling দরকার।
5. **Pagination:** GDELT `maxrecords` + time-window; Crossref `rows`/offset বা cursor; Europe PMC `cursorMark`; World Bank `page`/`per_page`; OpenAlex cursor pagination।
6. **Deduplication:** canonical URL (tracking parameters বাদ), DOI, provider-native external ID এবং normalized content hash ব্যবহার করুন।
7. **Event clustering:** একই ঘটনার একাধিক publisher report-কে `event_cluster_id` দিয়ে গ্রুপ করুন; মূল article/source record অক্ষুণ্ণ রাখুন।
8. **Historical indexing:** event/publication/update/ingestion date আলাদা রাখুন। GDELT historical backfill-এর জন্য Events/GKG files বা BigQuery-ভিত্তিক পদ্ধতি আলাদা করে যাচাই করুন।
9. **License gate:** `full_text_available`, `license_url`, `attribution_text`, `reuse_allowed`/`reuse_scope` সংরক্ষণ করুন। অনুমতি না থাকলে download/store/display বন্ধ রাখুন।
10. **Health checks:** provider latency, success rate, 429/5xx, last successful ingest এবং credential failure মনিটর করুন।
11. **User-facing transparency:** প্রতিটি item-এ source name, content completeness, publication/update time, original URL এবং license/attribution দেখান।

## ৭.২ Canonical Record — প্রস্তাবিত ক্ষেত্র

| Field | উদ্দেশ্য |
|---|---|
| `record_id` | Brintellio-র internal unique ID |
| `provider_id` | Provider Registry-এর foreign key |
| `external_id` | Provider-এর native ID |
| `canonical_url` | Tracking parameters বাদ দেওয়া canonical URL |
| `title`, `description`, `abstract` | পৃথক content fields; একে অপরের বিকল্প নয় |
| `content_text` | কেবল license/permission অনুযায়ী সংরক্ষিত Full-text |
| `content_completeness` | `link_only`, `metadata`, `snippet`, `abstract`, `full_text`, `structured_data` |
| `original_language`, `display_language` | source language ও translated/display language আলাদা |
| `authors`, `publisher`, `source_name` | provenance ও attribution |
| `doi`, `license_url`, `attribution_text` | scholarly identity ও reuse terms |
| `event_date`, `published_at`, `updated_at` | ঘটনাদিন, প্রথম প্রকাশ, শেষ আপডেট আলাদা |
| `ingested_at`, `retrieved_at` | ingestion/fetch audit timestamps |
| `geo`, `topics`, `entities` | search/filter/entity resolution |
| `content_hash`, `event_cluster_id` | duplicate detection ও event grouping |
| `raw_payload` | provider response audit/debugging; sensitive data বাদ দিয়ে |

---

# ৮. API Test Status ও Validation Checklist

## ৮.১ মূল গবেষণায় নথিভুক্ত পরীক্ষার অবস্থা

| সোর্স | মূল গবেষণায় পরীক্ষার ধরন | নথিভুক্ত ফলাফল/সীমাবদ্ধতা |
|---|---|---|
| GDELT DOC 2.0 | সীমিত live endpoint check | ২০২৬-১১-১৩ তারিখে ৪টি request-ই 429 পেয়েছে বলে উল্লেখ |
| OpenAlex | documentation-based | auth, pricing, cursor paging ও Full-text budget পর্যালোচিত; live key test নয় |
| Crossref | documentation-based | key ছাড়াই; `mailto` polite pool পরামর্শ |
| Europe PMC | documentation-based | key ছাড়াই; `pageSize`/cursor guidance |
| World Bank | documentation-based | endpoint ও pagination পর্যালোচিত |
| WHO GHO | documentation-based | license ও bulk limitation পর্যালোচিত |
| Internet Archive | documentation-based | advanced search ও license field পর্যালোচিত |
| Wikidata | documentation-based | rate limit ও User-Agent পর্যালোচিত |
| BBC Bangla RSS | URL/link check | feed সক্রিয় বলে নথিভুক্ত |
| Jago News 24 RSS | URL/link check | ২০২৬-১১-২১ তারিখে সক্রিয় বলে নথিভুক্ত |
| Open-Meteo, Nominatim, SEC EDGAR, NewsAPI | documentation-based | terms/quota/use limitations নথিভুক্ত |
| NASA/USGS/NOAA/ESA/CERN | পরীক্ষা হয়নি | Not verified |
| Bangladesh Bank/DSE API | পরীক্ষা হয়নি | Not verified |
| TheSportsDB | পরীক্ষা হয়নি | Not verified |
| BBS Microdata Portal API | পরীক্ষা হয়নি/চালু নয় বলে উল্লেখ | status পুনরায় যাচাই দরকার |

**সততার নোট:** মূল গবেষণার বেশিরভাগ validation documentation-based; live account/API key দিয়ে সব provider পরীক্ষা করা হয়নি। তাই “নথিতে যাচাই করা” এবং “Production environment-এ live-tested” একই অর্থে ব্যবহার করবেন না।

## ৮.২ Production acceptance checklist

- [ ] অফিসিয়াল API docs, pricing, quota, license ও Terms of Service-এর URL সংরক্ষিত।
- [ ] API key থাকলে secret manager-এ রাখা হয়েছে; frontend bundle ও Git history-তে নেই।
- [ ] 200/4xx/429/5xx response আলাদা করে handle করা হয়।
- [ ] JSON parse করার আগে status ও `Content-Type` পরীক্ষা করা হয়।
- [ ] Pagination ও cursor checkpoint persist করা হয়।
- [ ] Backoff + jitter + provider-specific rate limit চালু।
- [ ] Raw response এবং normalized record-এর provenance link আছে।
- [ ] Duplicate detection এবং event grouping কাজ করে।
- [ ] Event/publication/update/ingestion timestamps আলাদা।
- [ ] License gate ছাড়া Full-text persist বা republish হয় না।
- [ ] Provider health, latency, last success ও failure alert আছে।
- [ ] UI-তে content completeness ও source attribution দৃশ্যমান।

---

# ৯. Risk & Limitation Register

| ঝুঁকি | সম্ভাবনা/অবস্থা | প্রভাব | প্রতিরোধ/প্রতিকার |
|---|---|---|---|
| GDELT rate limit অনির্দেশ্য; 429 | উচ্চ | ingestion delay | backoff, jitter, cache, request batching ও historical files বিকল্প |
| NewsAPI free plan Production-এ ব্যবহার | মূল গবেষণা অনুযায়ী নিষিদ্ধ | ToS breach/account suspension | Production stack থেকে বাদ; GDELT + RSS |
| OpenAlex daily budget শেষ | মাঝারি | OA Full-text fetch বন্ধ | budget meter; metadata fallback; prioritized downloads |
| Open-Meteo free-tier commercial restriction | commercial হলে উচ্চ | terms violation | paid plan বা বিকল্প provider |
| Public Nominatim overuse | মাঝারি | IP block/service denial | self-hosted instance; throttle |
| Copyright/license violation | মাঝারি–উচ্চ | legal risk | OA/PD/CC permissions; link-out; provenance & license gate |
| WHO GHO BY-NC-SA license | commercial হলে উচ্চ | reuse restriction | legal review; permitted scope নির্ধারণ |
| API deprecation/schema changes | মাঝারি | provider integration failure | provider version/status; contract tests; fallback source |
| duplicate/syndicated news | উচ্চ | noisy feed, inflated trends | canonical URL, hashes, DOI, event clusters |
| API key leakage | নিম্ন–মাঝারি | unauthorized use | secret manager, rotation, audit |
| malicious uploaded files/URLs | মাঝারি | SSRF/malware/parser exploit | URL allowlist, SSRF protection, MIME/type checks, malware scan, sandboxed parsing |
| Bangla Full-text news API দুর্বল | উচ্চ/কভারেজ ফাঁক | local coverage কম | RSS + link-out; limitation UI-তে দেখানো |
| BBS API availability uncertainty | উচ্চ/অনিশ্চিত | Bangladesh official microdata gap | CSV/manual import; active হলে official API integration |
| Sports/live entertainment free API দুর্বল | উচ্চ | feature coverage gap | scope limited রাখুন বা paid data evaluate করুন |

---

# ১০. Implementation Roadmap

| ধাপ | সময়সীমা (মূল গবেষণার পরিকল্পনা) | কাজ | Exit criteria |
|---|---|---|---|
| **Phase 1 — Essential Source Foundation** | সপ্তাহ ১–৪ | GDELT, BBC Bangla, Jago RSS, World Bank; canonical schema; dedupe; health checks | data provenance, retry/backoff, source labels কাজ করছে |
| **Phase 2 — Global Content Expansion** | সপ্তাহ ৫–১০ | OpenAlex, Crossref, Europe PMC; OpenAlex budget counter; license gate; Wikidata; Internet Archive search | metadata/abstract/OA আলাদা; license enforcement test passed |
| **Phase 3 — Academic & Deep Research** | সপ্তাহ ১১–১৬ | OA PDF/TEI pipeline; Crossref reference graph; Europe PMC XML; Research Assistant/Literature Review backend | references traceable; no invented citations; budget-aware retrieval |
| **Phase 4 — Historical & Specialized Data** | সপ্তাহ ১৭–২২ | GDELT Events/GKG historical files; BigQuery evaluation; Archive license checks; WHO GHO; SEC EDGAR if needed | historical timestamps correct; legal constraints documented |
| **Phase 5 — Monitoring & Professional Intelligence** | সপ্তাহ ২৩–৩০ | event clustering, multi-perspective analysis, timeline, alerts/digests, reports, Brintellio API | end-to-end monitoring, source transparency, operational alerts |

এই সময়সীমা মূল নথির পরিকল্পনা; বাস্তব delivery estimate নয়। Provider access, team capacity, licensing review এবং infrastructure-এর ওপর নির্ভর করে পুনরায় পরিকল্পনা করতে হবে।

---

# ১১. Provider Registry ও পরিচালনার নিয়ম

মেশিন-রিডেবল বিস্তারিত তালিকা `Brintellio_Provider_Registry.json` ফাইলে রাখা হয়েছে। এতে মূল ১৪টি provider entry এবং প্রতিটির `provider_id`, website, API docs, auth, free class, quota, coverage, content completeness, license, integration status ও `last_verified_date` বজায় রাখা হয়েছে।

**Registry ব্যবহারের নিয়ম:**

1. `provider_id`-কে `provider_registry` টেবিলের stable primary key হিসেবে ব্যবহার করুন।
2. `integration_status` অনুযায়ী adapter সক্রিয়/নিষ্ক্রিয় করুন।
3. `last_verified_date` ৯০ দিনের বেশি পুরনো হলে review flag দিন; `verification_status` দিয়ে documentation review ও live test আলাদা করুন।
4. Provider terms বা schema বদলালে registry update এবং contract test চালান।
5. Unverified provider-কে Production dependency বানাবেন না।
6. API key registry-তে plain text হিসেবে রাখবেন না; secret reference রাখুন।

---

# ১২. চূড়ান্ত সিদ্ধান্ত — ১২টি প্রশ্নের উত্তর

**১. প্রথমে কোন provider integrate করা উচিত?**  
GDELT DOC 2.0, BBC Bangla RSS, Jago News 24 RSS, World Bank, OpenAlex, Crossref এবং Wikidata।

**২. প্রয়োজনীয় free/low-cost access কোনগুলোতে আছে?**  
GDELT, OpenAlex-এর free budget, Crossref, Europe PMC, World Bank, WHO GHO (license restriction-সহ), Internet Archive, Wikidata, SEC EDGAR, BBC/Jago RSS এবং BanglaJOL।

**৩. কোথায় Full-text পাওয়া যেতে পারে?**  
OpenAlex-এর OA works, Europe PMC-র OA subset, Internet Archive-এর অনুমোদিত PD/CC items, BanglaJOL-এর নির্দিষ্ট OA journals এবং user-uploaded documents। প্রতিটি item-এর license যাচাই আবশ্যক।

**৪. কোনগুলো মূলত metadata/snippet/abstract দেয়?**  
GDELT, BBC/Jago RSS, Crossref, Semantic Scholar, PubMed এবং NewsAPI।

**৫. শক্তিশালী historical source কোনগুলো?**  
Internet Archive, Wikidata, GDELT Events/GKG files, World Bank/WHO time series এবং Crossref/Europe PMC metadata।

**৬. বর্তমান বা ঘনঘন আপডেট হওয়া তথ্য কোথায়?**  
GDELT, BBC/Jago RSS, Wikidata, SEC EDGAR filings এবং (শর্তসাপেক্ষে) Open-Meteo forecast।

**৭. বাংলাদেশ ও বাংলা কন্টেন্টের জন্য কোনগুলো অগ্রাধিকার পাবে?**  
BBC Bangla RSS, Jago News 24 RSS, BanglaJOL, GDELT Bengali filter, Wikidata বাংলা labels এবং data.gov.bd/BBS-এর উপলভ্য সরকারি ডেটা। BBS API active ধরে নেওয়া যাবে না।

**৮. Free API দিয়ে কোন ক্ষেত্র দুর্বল?**  
Live sports, entertainment/celebrity, hyperlocal/local-language news, সরকারি microdata এবং বাংলাদেশের banking/stock exchange data।

**৯. সম্পূর্ণ ফ্রি ও আইনসম্মতভাবে কী পাওয়া কঠিন/সম্ভব নয়?**  
Reuters/AP-এর official Full-text feed, paywalled full text, commercial real-time sports feeds, Open-Meteo free-tier commercial use এবং NewsAPI Developer plan-এর Production use। অনুমতি ছাড়া scrape/store করাও গ্রহণযোগ্য নয়।

**১০. সোর্সগুলো কীভাবে একে অন্যের ঘাটতি পূরণ করে?**  
GDELT discovery দেয়; RSS স্থানীয় headline দেয়; OpenAlex/Europe PMC OA academic Full-text দিতে পারে; Crossref metadata ও references দেয়; World Bank/WHO statistics দেয়; Wikidata entity/context দেয়; Internet Archive historical discovery দেয়।

**১১. ন্যূনতম নির্ভরযোগ্য প্রথম-release stack কী?**  
GDELT + BBC Bangla RSS + Jago News 24 RSS + World Bank + OpenAlex + Crossref + Wikidata; সঙ্গে canonical data model, deduplication, event grouping এবং source-transparency UI।

**১২. পরে কোনগুলো যুক্ত হবে?**  
Europe PMC, Internet Archive, SEC EDGAR, আইনি পর্যালোচনার পর WHO GHO, self-hosted Nominatim, BanglaJOL এবং সক্রিয় হলে BBS microdata portal।

---

# উপসংহার

Brintellio-র দীর্ঘমেয়াদি শক্তি একটি “সুপার API” নয়; বরং একাধিক সোর্সের **সৎ, লাইসেন্স-সচেতন, provenance-ভিত্তিক এবং স্বচ্ছ সমন্বয়**। প্রতিটি উৎস কী দিয়েছে, কী দেয়নি, কোন তারিখের তথ্য, কোন লাইসেন্সে ব্যবহারযোগ্য এবং কোথায় যাচাই বাকি—এসব UI ও backend data model-এ দৃশ্যমান রাখতে হবে। এভাবেই Brintellio একটি নির্ভরযোগ্য Information, Research & Knowledge Intelligence Platform হিসেবে গড়ে উঠতে পারবে।
