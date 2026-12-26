# Azure Linux VM Backend Deployment Preparation

**Status (2026-12-26):** The owner identified `BRINTELLIO/Brintellio` as the production backend VM. It remains unprepared and no application release has been deployed. The current working tree contains uncommitted changes, so the latest successful Linux CI artifact does not include them. Read-only Azure and Cloudflare checks were performed; no VM configuration, NSG, DNS, certificate, secret, or application changes were made. The authoritative release/rollback contract is `07-deployment-authority-and-release-contract.md`.

## Read-Only Azure Inventory (2026-12-26)

- The VM is running in `eastasia`, size `Standard_B2ats_v2`, on Ubuntu 22.04. It has no resource tags, has a system-assigned managed identity, and the Azure guest agent reports `Ready`. The owner confirmed it is production, not an isolated staging host.
- The VM has a static public IP allocation. The root domain is hosted by Cloudflare; the selected `api.brintellio.me` DNS record is absent. The authenticated Cloudflare CLI can query the zone, but no DNS change was made.
- The NIC NSG allows inbound TCP 80 and 443 from any source and SSH TCP 22 only from a single `/32` source. It has no inbound allow for TCP 2202 or 3000. The guest SSH daemon nevertheless listens on both 22 and 2202; the NSG currently blocks external access to 2202. The host UFW firewall is inactive.
- The VM identity has the `Key Vault Secrets User` role on the existing production Key Vault. A metadata-only query through the VM identity found zero enabled secrets. The developer workstation is blocked by the vault firewall, as expected; no secret values were read. GitHub currently has no deployment environments or repository secrets configured.
- Azure Resource Health reports `Available`. A subscription-wide query found no Azure Backup vaults or disk snapshots. The owner states that free Supabase database export and Storage-object recovery are verified and declines new backup spend; those Supabase recovery artifacts were not independently tested. Supabase database backups do not include Storage objects.
- A read-only Azure Run Command confirmed that Node.js, Nginx, the backend systemd service, `/etc/brintellio/backend.env`, `/opt/brintellio/current`, and a listener on `127.0.0.1:3000` are absent. The local backend health check fails because the service is not installed. Environment values were not read.
- These are observations from 2026-12-26, not proof of authenticated application health or rollback readiness. No secrets were read and no VM, NSG, DNS, certificate, or application configuration was changed.

## Runtime Assessment

- `/backend` is an ESM Node.js 24.x / Hono HTTP API. Its engine constraint is `>=24.0.0 <26.0.0`; production runs `node dist/server.js`.
- The former Azure App Service B1 selection is superseded. VM SKU/region/capacity/cost still require separate approval and Linux workload evidence; the historical B2ats_v2 proposal is not automatically approved.
- `npm run build` compiles `src/` to `dist/`. Runtime dependencies are ordinary npm packages; the release process builds on Ubuntu x64 with Node 24 and packages production dependencies for that same Linux architecture.
- `HOST=127.0.0.1` keeps the Hono port private behind Nginx. The existing default `0.0.0.0` is only for local/development use.
- `server.ts` handles `SIGTERM`, stops accepting traffic, stops the optional worker, waits for connections and exits. Set `TimeoutStopSec` greater than the configured 10-second shutdown timeout.
- `/health/live` and `/health/ready` currently report process availability only. They do not verify Supabase, AI-provider or worker connectivity.
- Pino writes structured logs to stdout/stderr and redacts authorization, cookies, keys and secrets. systemd captures these in journald.
- `createJobHandlers()` registers Polar billing reconciliation only when a configured `PolarBillingService` is supplied. Other business handlers are not registered, and the example keeps `BACKGROUND_JOBS_ENABLED=false`; do not enable it until approved handlers and their quotas/configuration are available.
- User data is stored in Supabase, not on the VM. The VM should hold only OS files and immutable release artifacts.

## Prepared Assets

- `.github/workflows/backend-linux.yml` builds, tests, typechecks, packages and attests backend artifacts on Ubuntu 24.04 with Node 24. It uploads artifacts from `main`; it contains no Azure deployment step or credentials.
- `.github/workflows/deploy-backend-staging.yml` is a separate manual workflow that selects a successful `main` build by run ID and exact commit SHA, verifies both artifact checksums and attestations from the backend build workflow, then requires protected staging settings before Azure OIDC login. It checks VM staging tags/managed identity/running state, DNS-to-IP alignment, public management-port exposure, private blob access, a tagged staging Key Vault with the VM identity's vault-scoped secret-reader role, and exact Key Vault/Supabase URL/frontend-origin matches against the systemd runtime config. The Key Vault bootstrap also fails closed if its Supabase URL secret differs from the configured environment URL. It publishes uniquely prefixed artifacts, activates through VM managed identity/Run Command, performs HTTPS/CORS/authenticated read-only smoke checks, and conditionally invokes rollback.
- The workflow has not been run and its GitHub Environment/variables/secrets and Azure OIDC/RBAC are not configured. `STAGING_APPROVALS_CONFIGURED=true` is only an owner-set declaration; GitHub Environment required reviewers must be independently configured and verified in repository settings. The guard does not introspect that protection.
- `backend/deploy/validate-vm-config.sh` uses Nginx and systemd validation tools on Ubuntu CI to parse both reverse-proxy templates and the hardened service unit.
- `backend/deploy/build-release.sh` checks Bash syntax, runs lint/typecheck/unit/integration tests, builds TypeScript, installs production dependencies and smoke-starts the compiled production server before creating a SHA-256 checked archive.
- `backend/deploy/brintellio-backend.service` runs the app as a non-login `brintellio` account, reads a root-controlled environment file, restarts on failure and applies systemd filesystem/process hardening.
- `backend/deploy/install-service.sh` installs the service definition after Node 24 and real environment values are present. It does not configure Azure networking, firewall, Nginx or TLS.
- `backend/deploy/nginx-bootstrap.conf.example` is HTTP-only and intended only for ACME webroot certificate issuance.
- `backend/deploy/nginx-backend.conf.example` provides the final HTTPS reverse proxy, TLS 1.2/1.3, a 26 MiB upload ceiling, request/response forwarding, and default-host rejection. Replace `api.example.com` before use.
- `backend/deploy/deploy-release.sh` verifies an artifact checksum, atomically switches the active release, restarts the service, checks local readiness, and restores the old release if the check fails. It retains the current and previous releases plus recent history.
- `backend/deploy/rollback-release.sh` switches to the previous or explicitly named release and verifies health, restoring the pre-rollback release if it fails.
- `backend/deploy/cert-renew-deploy-hook.sh` validates Nginx configuration and reloads it after certificate renewal.
- `backend/deploy/backend.env.example` is a local direct-server example only; the VM systemd service does not read it. VM runtime configuration is non-secret and comes from `backend.runtime.example`; required values are loaded from the environment's Key Vault.

## Network And TLS

Recommended initial topology:

```text
Internet
  -> Azure NSG: TCP 80/443; TCP 22 restricted to operator IP/CIDR
  -> Nginx TLS termination on the VM
  -> systemd-managed Hono API on 127.0.0.1:3000
  -> Supabase and approved external providers over outbound HTTPS
```

Before deployment, choose the backend FQDN and reserve a static public IP. Create its DNS record, install Nginx and Certbot, substitute the FQDN in the bootstrap config, and issue a certificate using the webroot at `/var/www/letsencrypt`. Disable the Ubuntu default site after backing up its config to avoid duplicate `default_server` listeners. Install the final TLS config, run `nginx -t`, and reload Nginx. Configure Certbot renewal with `cert-renew-deploy-hook.sh` and verify a renewal in staging before relying on automatic renewal.

Apply the same restrictions in the Azure NSG and host firewall:

- Allow inbound TCP 80 and 443 for HTTP-01 certificate issuance and HTTPS.
- Allow inbound TCP 22 only from a fixed administrator CIDR, or use Azure Bastion/JIT instead.
- Do not expose TCP 3000 or the Node process directly to the Internet.
- Permit outbound HTTPS to Supabase and only the explicitly approved service endpoints. Preserve required DNS and time synchronization.
- Do not enable UFW remotely until the SSH allow rule has been tested; a mistaken rule can lock out the VM.
- The prepared Nginx templates are IPv4-only. If IPv6 is enabled on the NIC or DNS, add equivalent IPv6 NSG/firewall rules and listeners before publishing an AAAA record.

For UFW, substitute and test the real operator CIDR before enabling the firewall; then set default-deny inbound/default-allow outbound and allow only that SSH source plus TCP 80/443. Mirror those rules in the NSG. Do not add an inbound allow for port 3000.

## Service Install And Release

1. Use both Linux CI artifacts from `.github/workflows/backend-linux.yml`: the immutable release and the operations bundle. Verify each `.sha256` sidecar after transfer to the VM.
2. Install Node.js 24.x from the organization's approved signed package source. Install systemd, Nginx, Certbot, `curl`, `tar`, `flock` and `coreutils`.
3. Create `/opt/brintellio/ops` as a root-owned directory, then extract the operations bundle there with `tar --no-same-owner`. Create `/etc/brintellio/backend.runtime` from `backend.runtime.example` and set only non-secret values: the environment-specific Key Vault URL, the exact expected Supabase URL, and frontend origin. Keep it `root:root` mode `0600` until the service installer adjusts it; never put secret values in either artifact or the release archive.
4. Through the approved Azure control plane, add enabled values to the environment's Key Vault using these secret names: `supabase-url`, `supabase-publishable-key`, `supabase-secret-key`, and `storage-upload-signing-secret`. Never put secret values in chat, repository files, GitHub secrets, command-line arguments, or deployment logs. Optional integrations remain disabled until separately approved and validated.
5. As root, run `bash /opt/brintellio/ops/deploy/install-service.sh`; it creates the service account/group and locks the non-secret runtime config to `root:brintellio` mode `0640`. The service uses the VM's managed identity and the compiled Node.js bootstrap to fetch the four required secrets at startup, keeping values in process memory and failing closed if any are absent or unavailable. Transfer the release artifact and run `bash /opt/brintellio/ops/deploy/deploy-release.sh /path/to/brintellio-backend-RELEASE_ID.tar.gz RELEASE_ID`.
6. Verify `https://<backend-fqdn>/health/live`, `/health/ready`, API authentication, CORS and real Supabase access. The readiness endpoint is process-only, so also run an authenticated dependency smoke test before directing production traffic.
7. Roll back with `bash /opt/brintellio/ops/deploy/rollback-release.sh` or supply a known release ID. Confirm the old build and environment are compatible before database migrations; migrations are not automatically run by the deployment script.

The release/rollback scripts and manual staging workflow mutate a target VM and restart systemd. They were prepared but not run. No database migration is performed by the workflow. The production VM does not meet the staging workflow's isolation and target guards; do not point staging deployment settings at it.

## Logs, Monitoring And Recovery

- Application logs: `journalctl -u brintellio-backend.service`; Nginx access/error logs remain under `/var/log/nginx/`.
- Configure Azure Monitor Agent and a Data Collection Rule to collect systemd/journald and Nginx logs. Add Azure Monitor availability checks for `/health/live` and an authenticated backend smoke check outside the VM.
- Alert on repeated service restarts, health probe failures, sustained CPU above 70%, memory above 80%, OS disk above 75%, certificate expiry, and failed backup jobs. Tune thresholds after capturing real baseline load.
- The VM is intended to be stateless, so a paid Azure VM disk backup may be avoidable if a clean rebuild is demonstrated. Rebuild the OS/runtime from approved sources, restore the environment from the owner's secure secret source, and redeploy a verified immutable artifact. The rebuild and application recovery path have not yet been rehearsed.
- The owner states that Supabase database export and Storage-object recovery are available at no additional cost. This is owner-provided evidence, not an independently verified restore. Record the export date, storage-object coverage, and successful restore procedure before relying on it for production data recovery.
- No Azure Backup vault or disk snapshot exists in the active subscription. Do not create a paid backup resource unless the owner approves its cost.
- Release rollback is not database rollback. Use forward-compatible migrations and a separately reviewed database recovery plan.

## VM And Region Assessment

Workload evidence indicates a network/I/O-bound API that calls managed Supabase and remote AI services; there is no local database or GPU workload. There is no measured throughput, concurrency, memory baseline, SLO or confirmed Supabase region, so this is a starting-point assessment, not a load-tested size.

The previously mentioned 225k tokens/minute is an AI-provider quota target, not a VM throughput benchmark. The VM recommendation is not certified to sustain that rate; benchmark representative concurrent API requests, payload sizes, latency and memory before committing to a production SLO or multiple-instance design.

Historical read-only quota observations below are not current capacity approval. The selected VM's subscription, region, SKU, quota, price, and availability must be rechecked by the authorized owner before provisioning.

| Candidate | Fit and limits | East US PAYG compute estimate | Quota/availability check |
|---|---|---:|---|
| `Standard_D2s_v4`, one VM | 2 vCPU, 8 GiB RAM; dedicated general-purpose CPU for a small initial API. Older v4 generation is a compromise, not a long-term modern-series target. One VM is a single point of failure. | `$0.096/hour`, about `$70.08` per 730-hour month, compute only; disk, IP, bandwidth, backup and monitoring are extra. | East US family quota 0/4 and regional quota 0/6; SKU list had no subscription restriction. Actual capacity is not reserved and must be rechecked at provisioning. |

If production load grows or sustained CPU becomes material, request/validate Dsv5 or Dasv5 family quota and re-evaluate a modern 2-vCPU/8-GiB size. Do not use burstable sizes for sustained load. For high availability, move to at least two instances behind a load balancer; that consumes 4 vCPUs for two D2s_v4 instances and still needs zone/capacity validation. The current evidence does not justify autoscaling or a larger VM.

East US is only a quota-validated provisional region. Before selecting it, compare latency and residency requirements with the Supabase project region and principal users; no Supabase region or data-residency requirement was available in the repository. Prices and quota values were checked on 2026-12-19 and can change.

## Staging Readiness And Approval Gates

- The existing VM is confirmed production and must not be used as staging. The staging workflow intentionally rejects it; use an already approved isolated staging environment before a production release.
- Current NSG SSH access is limited to one `/32` CIDR and 2202/3000 have no inbound allow. Before publishing a service, remove the guest's unused 2202 listener, verify the operator's 22 access path, and configure a host firewall only with a tested recovery path.
- The selected production API FQDN is `api.brintellio.me`, but its DNS record and TLS certificate are absent. Create DNS and TLS only after the origin is installed, health-checked, and ready to receive traffic.
- Use a dedicated non-production Supabase project and deliver its URL/keys plus the storage signing secret through an approved secret store. Never copy production credentials or paste secrets into chat/repository files.
- The existing production Key Vault and VM identity role can be used without creating a new Azure resource, but the vault currently has no enabled secrets. Populate the approved secret names/values in the vault before installing/enabling the backend service; do not use GitHub repository secrets as a substitute for the production runtime secret store.
- Install and verify Node 24.x, Nginx, systemd, service config, and a CI-built artifact. The production VM currently has none of the application runtime/service pieces. The current backend workflow packages artifacts only; it does not deploy.
- Configure an external HTTPS health check, Azure Monitor/Log Analytics collection, alert rules and an action group for service restarts, health failures, certificate expiry and resource pressure. No such API-specific alerting was found in the subscription inventory.
- Configure the `brintellio-staging` GitHub Environment with required reviewers, then verify the protection rules in repository settings before setting `STAGING_APPROVALS_CONFIGURED=true`. Configure `STAGING_DEPLOYMENT_ENABLED=true` only after isolated Azure OIDC/RBAC, a separately tagged staging Key Vault and vault-scoped VM identity role, `STAGING_KEY_VAULT_RESOURCE_GROUP`/`STAGING_KEY_VAULT_URL`, staging target variables/secrets, protected storage, test credentials, and the VM's root-owned systemd runtime file all match the approved staging project/origin.
- The latest successful backend Linux CI run is for the committed `main` revision. It does not include the current uncommitted workspace changes. Do not deploy that older artifact as a substitute for the intended current source.
- Run the staging release, authenticated Supabase-backed API checks, HTTPS/CORS checks, rollback rehearsal and post-rollback health verification only after the above inputs and staging authorization are satisfied. Production release additionally requires the project-wide authenticated browser-to-API, migration/RLS, monitoring, and rollback gates.
- No VM, public IP, VNet/subnet, NSG, backup vault, Azure Monitor, DNS, TLS, secret, or application deployment changes were made in this assessment.
- Azure Student subscription SKU restrictions may change; check VM size availability and both regional/family quota again immediately before any separately approved creation. Capacity is not guaranteed by quota.
- Confirm the Cloudflare Worker's server-side backend origin, approved Worker origins and Supabase Auth configuration against the chosen backend FQDN. The browser should call the same-origin Next.js API/BFF routes.
- Register actual job handlers before enabling background jobs; do not interpret a green process health route as proof that AI, document processing, or scheduled jobs work.
