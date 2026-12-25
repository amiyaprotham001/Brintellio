# Azure Linux VM Backend Deployment Preparation

**Status:** Azure Linux VM is the selected backend target; prepared application assets have not been executed against a VM. A read-only Azure inventory on 2026-12-24 found a running VM in the active subscription, but no evidence identifies it as isolated staging. No VM, networking, DNS, firewall, certificate, secret, backup or application deployment changes were made. The authoritative independent release/rollback contract is `07-deployment-authority-and-release-contract.md`.

## Read-Only Azure Inventory (2026-12-24)

- Azure CLI is authenticated to the enabled `Azure for Students` subscription. One VM was returned: `BRINTELLIO/Brintellio`, provisioning succeeded, running in `eastasia`, size `Standard_B2ats_v2`, Ubuntu Server 22.04 image. It has no resource tags, managed identity, or VM extensions. No staging designation was visible; do not assume this is a disposable staging host.
- The VM has a static public IP allocation but no Azure DNS label/FQDN. The public IP is intentionally omitted from this repository report.
- The NIC NSG explicitly allows inbound TCP 80 and 443 from any source, SSH TCP 22 from any source, and port 2202 with any protocol from any source. The subnet has no separate NSG. This is not evidence of isolation; unrestricted SSH and 2202 are a critical exposure requiring owner-approved remediation before using the host for staging.
- Subscription-wide Azure Monitor metrics-alert and activity-log-alert queries returned empty arrays. One action group named `Application Insights Smart Detection` exists in another resource group, but it has only RBAC role receivers and no email/webhook receivers; this is not proof of VM health checks or API traffic alerting.
- No command was run inside the VM and no external HTTP/TLS probe was sent because the VM is not identified as staging. Node 24, Nginx, TLS, systemd service state, Supabase connectivity, authenticated API traffic, backup, and application rollback therefore remain unverified.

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
- `.github/workflows/deploy-backend-staging.yml` is a separate manual workflow that selects a successful `main` build by run ID and exact commit SHA, verifies both artifact checksums and attestations from the backend build workflow, then requires protected staging settings before Azure OIDC login. It checks VM staging tags/managed identity/running state, DNS-to-IP alignment, public management-port exposure, private blob access, and exact VM environment matching for the protected staging Supabase URL and frontend origin. It publishes uniquely prefixed artifacts, activates through VM managed identity/Run Command, performs HTTPS/CORS/authenticated read-only smoke checks, and conditionally invokes rollback.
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
- `backend/deploy/backend.env.example` lists required production values; it contains placeholders only and must never be installed as a live secret file.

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
3. Create `/opt/brintellio/ops` as a root-owned directory, then extract the operations bundle there with `tar --no-same-owner`. Create `/etc/brintellio/backend.env` from `/opt/brintellio/ops/deploy/backend.env.example` using the approved secret-delivery process. Keep the file `root:root` mode `0600` until the service installer adjusts it; never place real secrets in source control, either artifact, or the release archive.
4. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `STORAGE_UPLOAD_SIGNING_SECRET`, `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3000`, and exact `FRONTEND_ORIGINS`. Keep optional integrations disabled until approved and validated.
5. As root, run `bash /opt/brintellio/ops/deploy/install-service.sh`; it creates the service account/group and restricts the environment file to `root:brintellio` mode `0640`. Transfer the release artifact and run `bash /opt/brintellio/ops/deploy/deploy-release.sh /path/to/brintellio-backend-RELEASE_ID.tar.gz RELEASE_ID`.
6. Verify `https://<backend-fqdn>/health/live`, `/health/ready`, API authentication, CORS and real Supabase access. The readiness endpoint is process-only, so also run an authenticated dependency smoke test before directing production traffic.
7. Roll back with `bash /opt/brintellio/ops/deploy/rollback-release.sh` or supply a known release ID. Confirm the old build and environment are compatible before database migrations; migrations are not automatically run by the deployment script.

The release/rollback scripts and manual staging workflow mutate a target VM and restart systemd. They were prepared but not run. No database migration is performed by the workflow. Current subscription inventory shows no private staging storage account, and the unclassified VM does not meet the workflow's target guards; do not enable the workflow or set its target values until an isolated staging environment is approved and configured.

## Logs, Monitoring And Recovery

- Application logs: `journalctl -u brintellio-backend.service`; Nginx access/error logs remain under `/var/log/nginx/`.
- Configure Azure Monitor Agent and a Data Collection Rule to collect systemd/journald and Nginx logs. Add Azure Monitor availability checks for `/health/live` and an authenticated backend smoke check outside the VM.
- Alert on repeated service restarts, health probe failures, sustained CPU above 70%, memory above 80%, OS disk above 75%, certificate expiry, and failed backup jobs. Tune thresholds after capturing real baseline load.
- Enable Azure VM Backup for OS recovery with an agreed retention policy (suggested starting point: daily restore points, 7 daily and 4 weekly). Test restore into an isolated VM.
- The VM is stateless: restore service configuration/secrets from the approved secret manager and redeploy a verified artifact. Supabase is the business-data system of record; its backup/PITR policy and restore drill must be handled separately and verified with the project owner.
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

- Do not deploy to the existing untagged VM until the owner confirms it is non-production and isolated. Prefer a dedicated staging VM if this VM is shared/production; provision only after region/SKU/quota/cost and resource approval. The prepared workflow intentionally rejects its current lack of staging tags, managed identity and approved DNS, as well as public SSH/2202 rules.
- Restrict SSH to an approved operator CIDR or use Bastion/JIT, remove the unexplained public TCP 2202 rule, and confirm no Node port is exposed. Apply changes only after host ownership and impact are approved.
- Set up an approved staging backend FQDN and TLS certificate; the current static public IP has no DNS label. Do not repoint production DNS for staging.
- Use a dedicated non-production Supabase project and deliver its URL/keys plus the storage signing secret through an approved secret store. Never copy production credentials or paste secrets into chat/repository files.
- Install and verify Node 24.x, Nginx, systemd, service config, and the backend artifact. The current backend workflow packages artifacts only; it does not deploy.
- Configure an external HTTPS health check, Azure Monitor/Log Analytics collection, alert rules and an action group for service restarts, health failures, certificate expiry and resource pressure. No such API-specific alerting was found in the subscription inventory.
- Configure the `brintellio-staging` GitHub Environment with required reviewers, then verify the protection rules in repository settings before setting `STAGING_APPROVALS_CONFIGURED=true`. Configure `STAGING_DEPLOYMENT_ENABLED=true` only after isolated Azure OIDC/RBAC, staging target variables/secrets, protected storage, test credentials, and the VM's root-owned environment file all match the approved staging project/origin.
- Run the staging release, authenticated Supabase-backed API checks, HTTPS/CORS checks, rollback rehearsal and post-rollback health verification only after the above inputs and staging authorization are satisfied.
- No VM, public IP, VNet/subnet, NSG, backup vault, Azure Monitor, DNS, TLS, secret, or application deployment changes were made in this assessment.
- Azure Student subscription SKU restrictions may change; check VM size availability and both regional/family quota again immediately before any separately approved creation. Capacity is not guaranteed by quota.
- Confirm the Cloudflare Worker's server-side backend origin, approved Worker origins and Supabase Auth configuration against the chosen backend FQDN. The browser should call the same-origin Next.js API/BFF routes.
- Register actual job handlers before enabling background jobs; do not interpret a green process health route as proof that AI, document processing, or scheduled jobs work.
