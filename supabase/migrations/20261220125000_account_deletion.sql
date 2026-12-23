create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  status text not null default 'queued' check (status in ('queued', 'processing', 'retryable', 'requires_review', 'completed')),
  phase text not null default 'quiesce' check (phase in ('quiesce', 'retain_billing', 'purge_private_data', 'delete_auth', 'delete_storage')),
  attempts integer not null default 0 check (attempts between 0 and 12),
  available_at timestamptz not null default now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[A-Z0-9_]{1,80}$'),
  retained_billing_records integer not null default 0 check (retained_billing_records >= 0),
  check ((status = 'processing') = (lease_owner is not null and lease_expires_at is not null)),
  check ((status = 'completed') = (owner_id is null))
);

create unique index if not exists account_deletion_active_owner_idx
  on public.account_deletion_requests (owner_id)
  where status in ('queued', 'processing', 'retryable', 'requires_review');
create index if not exists account_deletion_claim_idx
  on public.account_deletion_requests (available_at, requested_at, id)
  where status in ('queued', 'retryable', 'processing');
comment on table public.account_deletion_requests is 'Minimal deletion audit and retry state; owner_id is cleared when account erasure completes.';

create table if not exists public.account_deletion_billing_policy (
  singleton_id smallint primary key check (singleton_id = 1),
  retention_days integer check (retention_days is null or retention_days between 1 and 3650),
  retention_basis text check (retention_basis is null or char_length(btrim(retention_basis)) between 1 and 300),
  updated_at timestamptz not null default now(),
  check ((retention_days is null) = (retention_basis is null))
);
insert into public.account_deletion_billing_policy (singleton_id) values (1) on conflict do nothing;
comment on table public.account_deletion_billing_policy is 'Administrator-configured legal retention. An unset policy blocks deletion when billing records exist.';

create table if not exists public.account_deletion_retained_billing_records (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.account_deletion_requests (id) on delete cascade,
  source_kind text not null check (source_kind in ('order', 'refund')),
  source_id uuid not null,
  source_status text not null,
  amount bigint not null check (amount >= 0),
  tax_amount bigint not null check (tax_amount >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  provider_modified_at timestamptz not null,
  retained_at timestamptz not null default now(),
  retain_until timestamptz not null,
  retention_basis text not null check (char_length(btrim(retention_basis)) between 1 and 300),
  unique (request_id, source_kind, source_id)
);
create index if not exists account_deletion_billing_expiry_idx
  on public.account_deletion_retained_billing_records (retain_until);
comment on table public.account_deletion_retained_billing_records is 'Minimal owner-free billing records retained only until the configured legal expiry.';

alter table public.account_deletion_requests enable row level security;
alter table public.account_deletion_billing_policy enable row level security;
alter table public.account_deletion_retained_billing_records enable row level security;
revoke all on public.account_deletion_requests, public.account_deletion_billing_policy,
  public.account_deletion_retained_billing_records from public, anon, authenticated;
grant all on public.account_deletion_requests, public.account_deletion_billing_policy,
  public.account_deletion_retained_billing_records to service_role;

create or replace function public.enforce_private_asset_storage_quota()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_owner uuid;
  v_workspace uuid;
  v_size bigint;
  v_old_size bigint := 0;
  v_asset public.storage_assets%rowtype;
  v_asset_id uuid;
  v_quota public.storage_quota_limits%rowtype;
begin
  if tg_op = 'DELETE' then
    if old.bucket_id <> 'brintellio-private-assets' then return old; end if;
    v_name := old.name;
    v_size := coalesce(nullif(old.metadata->>'size', '')::bigint, 0);
  else
    if tg_op = 'UPDATE' and old.bucket_id = 'brintellio-private-assets'
      and (new.bucket_id <> old.bucket_id or new.name <> old.name) then
      raise exception 'private storage object paths are immutable' using errcode = '22023';
    end if;
    if new.bucket_id <> 'brintellio-private-assets' then return new; end if;
    v_name := new.name;
    v_size := coalesce(nullif(new.metadata->>'size', '')::bigint, 0);
    if tg_op = 'UPDATE' then v_old_size := coalesce(nullif(old.metadata->>'size', '')::bigint, 0); end if;
  end if;
  if v_name !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$' then
    raise exception 'invalid private object path' using errcode = '22023';
  end if;
  v_owner := split_part(v_name, '/', 1)::uuid;
  v_workspace := split_part(v_name, '/', 2)::uuid;

  select quota.* into v_quota from public.storage_quota_limits quota
    where quota.owner_id = v_owner and quota.workspace_id = v_workspace for update;
  if not found and tg_op = 'DELETE' then return old; end if;
  if not found then raise exception 'storage quota is not provisioned' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.personal_workspaces workspace where workspace.id = v_workspace and workspace.owner_id = v_owner) then
    raise exception 'storage workspace owner mismatch' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    update public.storage_quota_limits set used_bytes = greatest(0, used_bytes - v_size), updated_at = now()
      where owner_id = v_owner and workspace_id = v_workspace;
    return old;
  end if;
  if tg_op = 'INSERT' then
    v_asset_id := split_part(v_name, '/', 3)::uuid;
    select asset.* into v_asset from public.storage_assets asset
      where asset.id = v_asset_id and asset.owner_id = v_owner and asset.workspace_id = v_workspace
        and asset.bucket = new.bucket_id and asset.object_key = new.name and asset.status = 'pending_upload'
      for update;
    if not found or v_size > v_asset.expected_bytes then
      raise exception 'storage upload reservation missing or exceeded' using errcode = '22023';
    end if;
    delete from public.storage_quota_reservations reservation
      where reservation.asset_id = v_asset.id and reservation.expires_at > now();
    if not found then raise exception 'storage upload reservation expired' using errcode = '22023'; end if;
    update public.storage_assets set actual_bytes = v_size where id = v_asset.id;
    update public.storage_quota_limits set reserved_bytes = greatest(0, reserved_bytes - v_asset.expected_bytes),
      used_bytes = used_bytes + v_size, updated_at = now()
      where owner_id = v_owner and workspace_id = v_workspace;
    return new;
  end if;
  if v_quota.used_bytes - v_old_size + v_size + v_quota.reserved_bytes > v_quota.max_bytes then
    raise exception 'storage quota exceeded' using errcode = 'P0001';
  end if;
  update public.storage_quota_limits set used_bytes = greatest(0, used_bytes - v_old_size + v_size), updated_at = now()
    where owner_id = v_owner and workspace_id = v_workspace;
  return new;
end;
$$;

create or replace function public.request_account_deletion()
returns table (request_id uuid, request_status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select auth.uid());
  v_request public.account_deletion_requests%rowtype;
begin
  if v_owner is null then raise exception 'account deletion requires authentication' using errcode = '42501'; end if;
  insert into public.account_deletion_requests (owner_id)
    values (v_owner)
    on conflict (owner_id) where status in ('queued', 'processing', 'retryable', 'requires_review') do nothing;
  select request.* into v_request from public.account_deletion_requests request
    where request.owner_id = v_owner and request.status in ('queued', 'processing', 'retryable', 'requires_review')
    order by request.requested_at desc limit 1;
  if not found then raise exception 'account deletion request was not persisted' using errcode = 'P0001'; end if;
  return query select v_request.id, v_request.status;
end;
$$;
revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

create or replace function public.claim_account_deletion_request(p_worker_id uuid)
returns setof public.account_deletion_requests
language plpgsql security definer set search_path = '' as $$
begin
  if p_worker_id is null then raise exception 'worker id is required' using errcode = '22023'; end if;
  return query
    with candidate as (
      select request.id from public.account_deletion_requests request
      where (request.status in ('queued', 'retryable') and request.available_at <= now())
        or (request.status = 'processing' and request.lease_expires_at <= now())
      order by request.available_at, request.requested_at, request.id
      for update skip locked limit 1
    )
    update public.account_deletion_requests request set status = 'processing',
      attempts = least(request.attempts + 1, 12), lease_owner = p_worker_id,
      lease_expires_at = now() + interval '2 minutes'
    from candidate where request.id = candidate.id
    returning request.*;
end;
$$;

create or replace function public.prepare_account_deletion(p_request_id uuid, p_worker_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  select request.owner_id into v_owner from public.account_deletion_requests request
    where request.id = p_request_id and request.status = 'processing' and request.lease_owner = p_worker_id
      and request.lease_expires_at > now() for update;
  if not found then raise exception 'account deletion lease lost' using errcode = '55000'; end if;
  if exists (select 1 from public.storage_assets where owner_id = v_owner and provider_id <> 'supabase-storage') then
    raise exception 'EXTERNAL_STORAGE_CLEANUP_REQUIRED' using errcode = '55000';
  end if;

  update public.background_job_schedules set enabled = false, updated_at = now() where owner_id = v_owner;
  update public.background_jobs set cancellation_requested = true, updated_at = now()
    where owner_id = v_owner and status = 'running';
  update public.background_jobs set status = 'cancelled', cancellation_requested = true,
    error_category = 'cancelled', finished_at = now(), updated_at = now()
    where owner_id = v_owner and status = 'queued';
  update public.background_jobs set status = 'cancelled', cancellation_requested = true,
    error_category = 'cancelled', lease_owner = null, lease_expires_at = null, finished_at = now(), updated_at = now()
    where owner_id = v_owner and status = 'running' and lease_expires_at <= now();

  update public.storage_processing_jobs set status = 'cancelled', error_code = 'ACCOUNT_DELETION',
    lease_owner = null, lease_expires_at = null, updated_at = now()
    where owner_id = v_owner and status in ('queued', 'retryable');
  update public.storage_processing_jobs set status = 'cancelled', error_code = 'ACCOUNT_DELETION',
    lease_owner = null, lease_expires_at = null, updated_at = now()
    where owner_id = v_owner and status = 'leased' and lease_expires_at <= now();

  update public.ai_feature_workflows set status = 'cancelled', error_code = 'ACCOUNT_DELETION', updated_at = now()
    where owner_id = v_owner and status in ('submitted', 'queued', 'running', 'retrieving_sources', 'analyzing_evidence', 'preparing_report');

  if exists (select 1 from public.background_jobs where owner_id = v_owner and status = 'running' and lease_expires_at > now())
    or exists (select 1 from public.storage_processing_jobs where owner_id = v_owner and status = 'leased' and lease_expires_at > now()) then
    return false;
  end if;

  delete from public.background_jobs where owner_id = v_owner;
  delete from public.background_job_schedules where owner_id = v_owner;
  delete from public.storage_processing_jobs where owner_id = v_owner;
  return true;
end;
$$;

create or replace function public.heartbeat_account_deletion_request(p_request_id uuid, p_worker_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.account_deletion_requests set lease_expires_at = now() + interval '2 minutes'
  where id = p_request_id and status = 'processing' and lease_owner = p_worker_id and lease_expires_at > now();
  return found;
end;
$$;

create or replace function public.retain_account_billing_for_deletion(p_request_id uuid, p_worker_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_days integer;
  v_basis text;
  v_count integer;
begin
  select request.owner_id into v_owner from public.account_deletion_requests request
    where request.id = p_request_id and request.status = 'processing' and request.lease_owner = p_worker_id
      and request.lease_expires_at > now() for update;
  if not found then raise exception 'account deletion lease lost' using errcode = '55000'; end if;

  select policy.retention_days, policy.retention_basis into v_days, v_basis
    from public.account_deletion_billing_policy policy where policy.singleton_id = 1;
  if (exists (select 1 from public.polar_orders where owner_id = v_owner)
      or exists (select 1 from public.polar_refund_records where owner_id = v_owner))
      and (v_days is null or v_basis is null) then
    raise exception 'BILLING_RETENTION_POLICY_REQUIRED' using errcode = '55000';
  end if;
  if v_days is null then return 0; end if;

  insert into public.account_deletion_retained_billing_records (
    request_id, source_kind, source_id, source_status, amount, tax_amount, currency,
    provider_modified_at, retain_until, retention_basis
  )
  select p_request_id, 'order', orders.order_id, orders.status, orders.amount, orders.tax_amount,
    orders.currency, orders.provider_modified_at, orders.provider_modified_at + make_interval(days => v_days), v_basis
  from public.polar_orders orders where orders.owner_id = v_owner
    and orders.provider_modified_at + make_interval(days => v_days) > now()
  on conflict (request_id, source_kind, source_id) do nothing;

  insert into public.account_deletion_retained_billing_records (
    request_id, source_kind, source_id, source_status, amount, tax_amount, currency,
    provider_modified_at, retain_until, retention_basis
  )
  select p_request_id, 'refund', refunds.refund_id, refunds.status, refunds.amount, refunds.tax_amount,
    refunds.currency, refunds.provider_modified_at, refunds.provider_modified_at + make_interval(days => v_days), v_basis
  from public.polar_refund_records refunds where refunds.owner_id = v_owner
    and refunds.provider_modified_at + make_interval(days => v_days) > now()
  on conflict (request_id, source_kind, source_id) do nothing;

  select count(*)::integer into v_count from public.account_deletion_retained_billing_records
    where request_id = p_request_id;
  update public.account_deletion_requests set retained_billing_records = v_count where id = p_request_id;
  return v_count;
end;
$$;

create or replace function public.purge_account_private_records(p_request_id uuid, p_worker_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  select request.owner_id into v_owner from public.account_deletion_requests request
    where request.id = p_request_id and request.status = 'processing' and request.lease_owner = p_worker_id
      and request.lease_expires_at > now() for update;
  if not found then raise exception 'account deletion lease lost' using errcode = '55000'; end if;

  perform set_config('app.account_erasure', 'on', true);
  delete from public.credit_ledger_entries where owner_id = v_owner;
  delete from public.polar_refund_records where owner_id = v_owner;
  delete from public.polar_webhook_events where external_customer_id = v_owner;
end;
$$;

create or replace function public.set_account_deletion_phase(p_request_id uuid, p_worker_id uuid, p_phase text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_phase not in ('retain_billing', 'purge_private_data', 'delete_auth', 'delete_storage') then
    raise exception 'invalid account deletion phase' using errcode = '22023';
  end if;
  update public.account_deletion_requests set phase = p_phase, lease_expires_at = now() + interval '2 minutes'
    where id = p_request_id and status = 'processing' and lease_owner = p_worker_id and lease_expires_at > now();
  return found;
end;
$$;

create or replace function public.defer_account_deletion_request(p_request_id uuid, p_worker_id uuid, p_wait_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (p_wait_seconds between 1 and 3600) then raise exception 'invalid deletion retry delay' using errcode = '22023'; end if;
  update public.account_deletion_requests set status = 'retryable', available_at = now() + make_interval(secs => p_wait_seconds),
    lease_owner = null, lease_expires_at = null where id = p_request_id and status = 'processing'
      and lease_owner = p_worker_id and lease_expires_at > now();
  return found;
end;
$$;

create or replace function public.fail_account_deletion_request(p_request_id uuid, p_worker_id uuid, p_error_code text, p_retry_seconds integer)
returns text language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if p_error_code !~ '^[A-Z0-9_]{1,80}$' or not (p_retry_seconds between 1 and 86400) then
    raise exception 'invalid account deletion failure' using errcode = '22023';
  end if;
  update public.account_deletion_requests set
    status = case when p_error_code in ('BILLING_RETENTION_POLICY_REQUIRED', 'EXTERNAL_STORAGE_CLEANUP_REQUIRED') or attempts >= 12 then 'requires_review' else 'retryable' end,
    available_at = now() + make_interval(secs => p_retry_seconds), last_error_code = p_error_code,
    lease_owner = null, lease_expires_at = null
  where id = p_request_id and status = 'processing' and lease_owner = p_worker_id and lease_expires_at > now()
  returning status into v_status;
  return v_status;
end;
$$;

create or replace function public.complete_account_deletion_request(p_request_id uuid, p_worker_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.account_deletion_requests set status = 'completed', owner_id = null, completed_at = now(),
    last_error_code = null, lease_owner = null, lease_expires_at = null
  where id = p_request_id and status = 'processing' and lease_owner = p_worker_id and lease_expires_at > now();
  return found;
end;
$$;

create or replace function public.resume_account_deletion_request(p_request_id uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.account_deletion_requests set status = 'queued', attempts = 0, available_at = now(), last_error_code = null
  where id = p_request_id and status = 'requires_review'
  returning true
$$;

create or replace function public.purge_expired_account_deletion_billing_records()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  delete from public.account_deletion_retained_billing_records where retain_until <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.enforce_account_deletion_workflow()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'account_deletion_pending', 'false') <> 'true'
    or not exists (
      select 1 from public.account_deletion_requests request
      where request.owner_id = old.id and request.status = 'processing' and request.phase = 'delete_auth'
    ) then
    raise exception 'ACCOUNT_DELETION_WORKFLOW_REQUIRED' using errcode = '42501';
  end if;
  return old;
end;
$$;
revoke all on function public.enforce_account_deletion_workflow() from public, anon, authenticated, service_role;
drop trigger if exists require_account_deletion_workflow on auth.users;
create trigger require_account_deletion_workflow
  before delete on auth.users
  for each row execute function public.enforce_account_deletion_workflow();

create or replace function public.reject_credit_ledger_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('app.account_erasure', true) = 'on'
    and current_setting('request.jwt.claim.role', true) = 'service_role' then
    return old;
  end if;
  raise exception 'credit ledger entries are append-only' using errcode = '55000';
end;
$$;

revoke all on function public.claim_account_deletion_request(uuid), public.prepare_account_deletion(uuid, uuid),
  public.heartbeat_account_deletion_request(uuid, uuid),
  public.retain_account_billing_for_deletion(uuid, uuid), public.purge_account_private_records(uuid, uuid),
  public.set_account_deletion_phase(uuid, uuid, text), public.defer_account_deletion_request(uuid, uuid, integer),
  public.fail_account_deletion_request(uuid, uuid, text, integer), public.complete_account_deletion_request(uuid, uuid),
  public.resume_account_deletion_request(uuid), public.purge_expired_account_deletion_billing_records()
  from public, anon, authenticated;
grant execute on function public.claim_account_deletion_request(uuid), public.prepare_account_deletion(uuid, uuid),
  public.heartbeat_account_deletion_request(uuid, uuid),
  public.retain_account_billing_for_deletion(uuid, uuid), public.purge_account_private_records(uuid, uuid),
  public.set_account_deletion_phase(uuid, uuid, text), public.defer_account_deletion_request(uuid, uuid, integer),
  public.fail_account_deletion_request(uuid, uuid, text, integer), public.complete_account_deletion_request(uuid, uuid),
  public.resume_account_deletion_request(uuid), public.purge_expired_account_deletion_billing_records()
  to service_role;
