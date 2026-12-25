# Azure VM And Service Cost Estimate

**Prepared:** 2026-12-17
**Currency:** USD retail, indicative only
**Region used for the VM lookup:** East US because no target region was supplied
**Status:** PARTIAL ESTIMATE - NOT A QUOTE, BUDGET, OR SPEND APPROVAL

## Summary

The only priced resource in this estimate is one Linux `Standard_B2ats_v2` VM at public Azure Retail Prices API pay-as-you-go rates. The current API returned **$0.0094/hour** for the standard (non-Spot, non-low-priority) East US meter. At the planning assumption of 730 billable hours/month:

`$0.0094/hour × 730 hours = $6.862/month` (about **$6.86/month** for VM compute only).

This excludes every separately billed dependency, disk, public IP, network/egress, backup, monitoring, email, AI, database, storage, taxes, support and promotion. It is not a full-system total. Exact region, OS image, subscription/offer discounts, quota and availability are unverified. The low compute price does not resolve the 1 GiB memory / 20% CPU-baseline suitability concern.

No free-tier allowance, trial credit, reservation, savings plan, Spot, low-priority rate, or commercial entitlement is applied. Verify current offer and commercial eligibility with the resource owner and Azure Pricing Calculator before a budget decision.

## Azure Resource Inventory

| Resource | Classification | Pricing basis / current estimate | Free allowance and after-quota behavior | Owner verification required |
|---|---|---|---|---|
| One `Standard_B2ats_v2` VM | Fixed while running | East US retail API: `$0.0094/hour`; 730 h/month => `$6.86/month` compute only. One always-on instance assumed; calculate actual billable hours from approved schedule. | No free allowance assumed. Trial credit does not make the SKU permanently free. Spot/low-priority is excluded because interruption is unacceptable for the initial API. | Region/SKU availability, vCPU quota, offer discounts, Linux meter, tax/currency, reservation, actual uptime, capacity and whether B-series bursting is appropriate. |
| Managed OS disk | Fixed while provisioned; size/type-dependent | **Unknown / not priced.** The SKU has no local/temp disk; a remote managed OS disk is a separate resource. | No free disk allowance assumed. Provisioned capacity/tier and snapshots are billable; verify current disk offers. | Distribution/image default disk size, Standard SSD vs other tier, IOPS/throughput, snapshots, retention and exact region rates. |
| Public IPv4 / NIC / VNet | Fixed and/or usage-dependent | **Unknown / not priced.** Need an approved ingress/addressing design for a public API origin. | No free allowance assumed. Public IP, network security and related options can add charges. | Static IP requirement, whether Cloudflare proxy/origin paths alter IP use, inbound/outbound architecture, VNet design and current prices. |
| Internet egress / bandwidth | Variable | **Unknown until request/response/upload volumes and routing are known.** | Do not assume all transfer is free. Verify current regional included transfer allowances and charges, then price traffic beyond them. | Monthly GB by direction/region, cross-region data paths, CDN/proxy, image/file transfers, API response sizes and current Azure bandwidth rules. |
| Azure VM backup / disk snapshots | Fixed plus storage/instance usage | **Unknown / not priced.** Needed only for host recovery; does not protect Supabase data. | No free backup allowance assumed. Backup storage, protected-instance and retention charges may apply. | Recovery-point/recovery-time objectives, frequency, retention, vault tier, snapshot policy and restore testing. |
| Azure Monitor / VM Insights / Log Analytics | Variable by metrics/log ingestion/retention | **Unknown / not priced.** App and VM telemetry are required for safe operation. | Some offers may include quotas; none assumed. After allowances, ingestion/retention can be billable. | Workspace region, daily GB, retention, sampling, diagnostic settings, VM agent coverage, alert count and export/egress. |
| DNS and domain | Fixed/renewal, possibly transfer/query variable | **Unknown.** Existing frontend has a Cloudflare Workers hostname in config; the backend API domain/zone and registrar are not confirmed. | Cloud DNS/free plans may include DNS service, but registration, premium DNS, DNSSEC or paid plan features may cost extra. No free assumption applied. | Domain owner/registrar renewal, DNS provider/plan, subdomain/cert ownership, TTL and transfer/renewal prices. |
| TLS certificate | Usually no certificate fee if an approved free CA is used; operational cost remains | **Unknown design.** A public HTTPS backend origin is required for the BFF. | Free certificate issuance may be available, but it does not make public IP, edge/proxy or operations free. No paid certificate selected. | CA/edge choice, origin TLS mode, automated renewal, certificate storage, renewal monitoring and current provider terms. |

## Application And Third-Party Service Inventory

| Service/workload | Classification | Cost basis | Free allowance and after-quota behavior | Current status / verification |
|---|---|---|---|---|
| Supabase PostgreSQL/Auth | Fixed plan and usage-based overages | Plan, compute, database storage, backups/PITR, Auth MAU, egress and network use depend on actual project/region/plan and load. **Total unknown.** | Free plans/quotas are subject to present terms, caps and commercial-use eligibility. Do not assume free-tier production suitability. Price all usage after quota from the current Supabase plan. | No production Supabase project, region, paid plan, quota, backup entitlement, or deployed migration was verified in this workspace. |
| Supabase Storage | Included quota/usage plus overages depending on plan | Stored GB, operations, transfer/egress, backups/retention. **Total unknown.** | Free included storage/egress may be limited; overages or plan upgrades may apply. No production allowance assumed. | Private storage code exists; live bucket, project plan, data volume and retention are unverified. `docs/backend/42-storage-usage-and-cost.md` has no live estimate. |
| Database-backed queue | Variable load on Supabase and VM; no separate queue bill selected | Current design uses a PostgreSQL job ledger and one colocated worker only if enabled. No handler is currently registered and feature stays disabled; no extra queue service is included. | No separate queue free tier assumed. Any DB plan limits/overages still apply. | Verify plan/RPC/migration support, worker permission boundary, load and retention before enabling. |
| Separate worker/queue (Service Bus, Redis, Functions, Container Apps) | Not selected; would be incremental fixed/variable cost | **Not included.** There is no measured reason or owner approval for these resources. | Do not infer free production capacity from trial/free-tier marketing. Price if a measured isolation need is approved. | `docs/backend/14-queue-and-worker-decision.md` explicitly defers separate infrastructure. |
| AI provider/proxy | Variable per provider/model/request/token/modality | **Unknown and potentially material.** The backend model registry is empty; no production provider/rate/budget is verified. | Provider promotional/free quotas vary and can be excluded from commercial use; assume zero included quota and price all billable usage until verified. BYOK shifts provider charges to the user only if product terms/controls clearly establish that. | Keep AI disabled/unconfigured until provider terms, rates, model, privacy, retention, quality and per-user/global budgets are approved. |
| OCR/PDF/audio/extraction workers | Variable provider usage and/or incremental compute | **Not included.** No registered job handlers; no OCR, PDF extraction, audio extraction, local embedding or unrestricted AI worker may run in this API process. | No free compute/provider allowance assumed. | New worker service requires measured workload, data/quality controls and separate resource/spend approval. |
| Polar billing | Transaction fees; possibly plan/product-specific charges | **Unknown.** Provider payments/transaction rates, disputes and refunds depend on commercial agreement and usage. | No free processing assumption. Platform has no verified product/webhook/active checkout. | Existing Polar organization is `created`; products/webhook/checkout are not configured. Owner must verify current rate card and tax/payout implications. |
| Monetag | Revenue-share/contract-dependent, not treated as guaranteed income | **Unknown; no cost/revenue netted against spend.** | Do not assume a free service or guaranteed revenue. | Feature is disabled; approval, consent/placement policy, contract and paid-user exclusions must pass before activation. |
| Email delivery | Variable by provider, volume and deliverability tier | **Unknown.** No approved transactional email provider or SMTP configuration was verified. | Free message allowances can restrict production/commercial use; assume no allowance. | Confirm whether Supabase Auth's included email is sufficient; verify limits, custom SMTP pricing, sender domain, bounce handling and retention. |
| Cloudinary or other media vendor | Optional usage-based cost | **Excluded from base design.** No configured provider or approved rate. | Free transformations/storage limits do not imply commercial rights or stable production allowance. | Only owner-approved suitable public/media cases; not assumed for private documents. |
| Frontend hosting (Cloudflare Workers + OpenNext) | Separate hosting account/plan and usage | Selected target; no current production deployment or quote verified. Not included in backend VM total. | Check current plan quota and commercial terms; overage prices unknown here. | Local Worker build/preview is not production release approval; verify account limits and rates before deployment. |
| Domain renewal, incident support, human operations | Fixed/contract and labor | **Unknown.** | No free-tier assumption. | Owner must include registration, support plan, backup/restore labor, on-call, security response and certificate lifecycle. |

## Cost Scenarios And Limits

- **Compute-only floor (not a complete system):** one VM running 730 hours at the queried East US retail rate: approximately `$6.86/month`.
- **Intermittent use:** compute is estimated as `$0.0094 × billable running hours`; all provisioned ancillary resources may remain billed while the VM is stopped. Obtain the actual billing semantics for the chosen deployment and deallocation method before relying on savings.
- **Production monthly total:** cannot be calculated honestly until region, disk, IP/network, traffic, monitoring, backup, database plan, storage/egress, email and provider usage are verified. Do not present `$6.86` as the production total.
- **Free-tier treatment:** the estimate assumes `$0` free quota/credits/discounts. The owner must verify account eligibility, SKU coverage, duration, commercial terms, region availability and the paid rate after each quota. A quota exhausted or promotional credit expiration can create billable usage; use budget alerts and service-level caps as well as Azure Cost Management.
- **Capacity caveat:** compute pricing says nothing about application fit. `Standard_B2ats_v2` has 1 GiB RAM and 20% baseline CPU. Cost or free quota must not override the resource-safety and no-heavy-worker gates in `docs/backend/62-azure-deployment.md`.

## Reproducible Price Source

On 2026-12-17, the public Azure Retail Prices API query for `Virtual Machines`, `eastus`, `Standard_B2ats_v2`, and `Consumption` returned the standard non-Spot meter `B2ats v2` at `$0.0094` per hour, in USD. The same response contained separate Spot and Low Priority meters; those were excluded. The lookup is public retail data, not a subscription-specific quote.

- [Azure Retail Prices API](https://prices.azure.com/api/retail/prices?$filter=serviceName%20eq%20%27Virtual%20Machines%27%20and%20armRegionName%20eq%20%27eastus%27%20and%20armSkuName%20eq%20%27Standard_B2ats_v2%27%20and%20productName%20eq%20%27Virtual%20Machines%20Basv2%20Series%27%20and%20priceType%20eq%20%27Consumption%27)
- [Microsoft Basv2 size and credit specifications](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/general-purpose/basv2-series)
- [Azure Pricing Calculator](https://azure.microsoft.com/en-us/pricing/calculator/)

Before any spend approval, rerun the price lookup for the owner-selected region/OS and use the Azure Pricing Calculator for the complete, owner-verified bill of materials. No subscription quota/capacity lookup was performed.
