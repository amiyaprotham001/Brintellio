create or replace function public.save_ai_usage_result(
  p_owner_id uuid,
  p_reservation_id uuid,
  p_result jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation public.ai_usage_reservations%rowtype;
begin
  if p_owner_id is null or p_reservation_id is null or p_result is null
    or jsonb_typeof(p_result) <> 'object'
    or coalesce(p_result->>'requestFingerprint' ~ '^[0-9a-f]{64}$', false) = false
    or nullif(p_result->>'planReservationId', '') is null
    or nullif(p_result->'event'->>'actorId', '') is null
    or p_result->'event'->>'actorId' <> p_owner_id::text
    or nullif(p_result->'event'->>'requestId', '') is null
    or not (p_result ? 'output') then
    raise exception 'invalid AI request result' using errcode = '22023';
  end if;

  select reservation.* into v_reservation
    from public.ai_usage_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = p_owner_id
    for update;
  if not found then raise exception 'AI reservation not found' using errcode = '42501'; end if;
  if p_result->'event'->>'requestId' <> v_reservation.request_id::text then
    raise exception 'AI result request mismatch' using errcode = '42501';
  end if;
  if v_reservation.result is not null then
    if v_reservation.result = p_result then return; end if;
    raise exception 'AI request result is immutable' using errcode = '23505';
  end if;
  if v_reservation.status not in ('reserved', 'ambiguous') then
    raise exception 'AI reservation is not recoverable' using errcode = '23514';
  end if;

  update public.ai_usage_reservations set result = p_result where id = v_reservation.id;
end;
$$;

create or replace function public.grant_usage_credits(
  p_owner_id uuid, p_scope_kind text, p_scope_id uuid, p_unit text,
  p_units bigint, p_idempotency_key text, p_source_ref text default null
)
returns table (duplicate boolean, available_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.credit_accounts%rowtype;
  v_entry public.credit_ledger_entries%rowtype;
  v_available bigint;
begin
  if p_units is null or p_units <= 0 or p_owner_id is null or p_scope_id is null or p_scope_kind is null
    or p_scope_kind not in ('user', 'workspace') or p_unit is null
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 220 then
    raise exception 'invalid credit grant' using errcode = '22023';
  end if;
  if (p_scope_kind = 'user' and p_scope_id <> p_owner_id)
    or (p_scope_kind = 'workspace' and not exists (
      select 1 from public.personal_workspaces workspace where workspace.id = p_scope_id and workspace.owner_id = p_owner_id
    )) then raise exception 'credit scope denied' using errcode = '42501'; end if;

  insert into public.credit_accounts (owner_id, scope_kind, scope_id, unit)
    values (p_owner_id, p_scope_kind, p_scope_id, p_unit) on conflict do nothing;
  select account.* into v_account from public.credit_accounts account
    where account.owner_id = p_owner_id and account.scope_kind = p_scope_kind and account.scope_id = p_scope_id and account.unit = p_unit for update;
  select entry.* into v_entry from public.credit_ledger_entries entry
    where entry.owner_id = p_owner_id and entry.scope_kind = p_scope_kind and entry.scope_id = p_scope_id
      and entry.unit = p_unit and entry.idempotency_key = p_idempotency_key;
  if found then
    if v_entry.entry_type <> 'grant' or v_entry.units_delta <> p_units or v_entry.source_ref is distinct from p_source_ref then
      raise exception 'credit grant idempotency key conflict' using errcode = '23505';
    end if;
    return query select true, v_account.available_units;
    return;
  end if;

  insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, idempotency_key, source_ref)
    values (p_owner_id, p_scope_kind, p_scope_id, p_unit, 'grant', p_units, p_idempotency_key, p_source_ref);
  update public.credit_accounts as account set available_units = account.available_units + p_units, updated_at = now()
    where account.owner_id = p_owner_id and account.scope_kind = p_scope_kind and account.scope_id = p_scope_id and account.unit = p_unit
    returning account.available_units into v_available;
  return query select false, v_available;
end;
$$;

create or replace function public.reserve_usage_credits(
  p_owner_id uuid, p_scope_kind text, p_scope_id uuid, p_unit text,
  p_units bigint, p_idempotency_key text
)
returns table (reservation_id uuid, duplicate boolean, available_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.credit_accounts%rowtype;
  v_reservation public.credit_reservations%rowtype;
  v_available bigint;
begin
  if p_units is null or p_units <= 0 or p_owner_id is null or p_scope_id is null or p_scope_kind is null
    or p_scope_kind not in ('user', 'workspace') or p_unit is null
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200 then
    raise exception 'invalid credit reservation' using errcode = '22023';
  end if;
  if (p_scope_kind = 'user' and p_scope_id <> p_owner_id)
    or (p_scope_kind = 'workspace' and not exists (
      select 1 from public.personal_workspaces workspace where workspace.id = p_scope_id and workspace.owner_id = p_owner_id
    )) then raise exception 'credit scope denied' using errcode = '42501'; end if;

  select account.* into v_account from public.credit_accounts account
    where account.owner_id = p_owner_id and account.scope_kind = p_scope_kind and account.scope_id = p_scope_id and account.unit = p_unit for update;
  if not found then raise exception 'insufficient credits' using errcode = 'P0001'; end if;
  select reservation.* into v_reservation from public.credit_reservations reservation
    where reservation.owner_id = p_owner_id and reservation.scope_kind = p_scope_kind
      and reservation.scope_id = p_scope_id and reservation.unit = p_unit and reservation.idempotency_key = p_idempotency_key;
  if found then
    if v_reservation.reserved_units <> p_units then
      raise exception 'credit reservation idempotency key conflict' using errcode = '23505';
    end if;
    return query select v_reservation.id, true, v_account.available_units;
    return;
  end if;
  if v_account.available_units < p_units then raise exception 'insufficient credits' using errcode = 'P0001'; end if;

  insert into public.credit_reservations (owner_id, scope_kind, scope_id, unit, idempotency_key, reserved_units, status)
    values (p_owner_id, p_scope_kind, p_scope_id, p_unit, p_idempotency_key, p_units, 'reserved') returning id into reservation_id;
  insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, idempotency_key, reservation_id)
    values (p_owner_id, p_scope_kind, p_scope_id, p_unit, 'reservation', -p_units, 'reserve:' || p_idempotency_key, reservation_id);
  update public.credit_accounts as account set available_units = account.available_units - p_units,
    reserved_units = account.reserved_units + p_units, updated_at = now()
    where owner_id = p_owner_id and scope_kind = p_scope_kind and scope_id = p_scope_id and unit = p_unit
    returning account.available_units into v_available;
  duplicate := false;
  available_units := v_available;
  return next;
end;
$$;

create or replace function public.settle_usage_credits(
  p_owner_id uuid, p_reservation_id uuid, p_actual_units bigint, p_settlement_key text
)
returns table (duplicate boolean, available_units bigint, spent_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_reservation public.credit_reservations%rowtype;
  v_account public.credit_accounts%rowtype;
  v_settlement public.credit_ledger_entries%rowtype;
  v_release bigint;
  v_available bigint;
  v_spent bigint;
begin
  if p_actual_units is null or p_actual_units < 0 or p_settlement_key is null
    or char_length(p_settlement_key) not between 1 and 220 then
    raise exception 'invalid credit settlement' using errcode = '22023';
  end if;
  select reservation.* into v_reservation from public.credit_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = p_owner_id for update;
  if not found then raise exception 'credit reservation not found' using errcode = '42501'; end if;
  select account.* into v_account from public.credit_accounts account
    where account.owner_id = v_reservation.owner_id and account.scope_kind = v_reservation.scope_kind
      and account.scope_id = v_reservation.scope_id and account.unit = v_reservation.unit for update;
  if v_reservation.status = 'settled' then
    select entry.* into v_settlement from public.credit_ledger_entries entry
      where entry.owner_id = p_owner_id and entry.scope_kind = v_reservation.scope_kind
        and entry.scope_id = v_reservation.scope_id and entry.unit = v_reservation.unit
        and entry.entry_type = 'settlement' and entry.source_ref = p_reservation_id::text;
    if not found or v_reservation.settled_units <> p_actual_units or v_settlement.spent_units_delta <> p_actual_units
      or v_settlement.idempotency_key <> 'settlement:' || p_settlement_key then
      raise exception 'credit settlement idempotency key conflict' using errcode = '23505';
    end if;
    return query select true, v_account.available_units, v_account.spent_units;
    return;
  end if;
  if v_reservation.status <> 'reserved' then raise exception 'credit reservation is terminal' using errcode = '55000'; end if;
  if p_actual_units > v_reservation.reserved_units then raise exception 'invalid credit settlement' using errcode = '22023'; end if;
  v_release := v_reservation.reserved_units - p_actual_units;
  if v_release > 0 then
    insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, idempotency_key, source_ref)
      values (v_reservation.owner_id, v_reservation.scope_kind, v_reservation.scope_id, v_reservation.unit,
        'release', v_release, 'settle-release:' || p_settlement_key, p_reservation_id::text);
  end if;
  insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, spent_units_delta, idempotency_key, source_ref)
    values (v_reservation.owner_id, v_reservation.scope_kind, v_reservation.scope_id, v_reservation.unit,
      'settlement', 0, p_actual_units, 'settlement:' || p_settlement_key, p_reservation_id::text);
  update public.credit_accounts as account set available_units = account.available_units + v_release,
    reserved_units = account.reserved_units - v_reservation.reserved_units,
    spent_units = account.spent_units + p_actual_units, updated_at = now()
    where owner_id = v_reservation.owner_id and scope_kind = v_reservation.scope_kind
      and scope_id = v_reservation.scope_id and unit = v_reservation.unit
    returning account.available_units, account.spent_units into v_available, v_spent;
  update public.credit_reservations set status = 'settled', settled_units = p_actual_units, settled_at = now()
    where id = v_reservation.id;
  duplicate := false;
  available_units := v_available;
  spent_units := v_spent;
  return next;
end;
$$;

create or replace function public.reverse_usage_credits(
  p_owner_id uuid, p_entry_id uuid, p_units bigint, p_idempotency_key text, p_source_ref text default null
)
returns table (duplicate boolean, available_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.credit_ledger_entries%rowtype;
  v_existing public.credit_ledger_entries%rowtype;
  v_account public.credit_accounts%rowtype;
  v_reversed bigint;
  v_delta bigint;
  v_spent_delta bigint;
  v_available bigint;
begin
  select entry.* into v_entry from public.credit_ledger_entries entry where entry.id = p_entry_id and entry.owner_id = p_owner_id;
  if not found or v_entry.entry_type not in ('grant', 'settlement') then raise exception 'credit entry cannot be reversed' using errcode = '42501'; end if;
  if p_units is null or p_units <= 0 or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 220 then
    raise exception 'invalid credit reversal' using errcode = '22023';
  end if;
  select account.* into v_account from public.credit_accounts account where account.owner_id = v_entry.owner_id
    and account.scope_kind = v_entry.scope_kind and account.scope_id = v_entry.scope_id and account.unit = v_entry.unit for update;
  select entry.* into v_existing from public.credit_ledger_entries entry where entry.owner_id = p_owner_id
    and entry.scope_kind = v_entry.scope_kind and entry.scope_id = v_entry.scope_id and entry.unit = v_entry.unit
    and entry.idempotency_key = p_idempotency_key;
  if found then
    v_delta := case when v_entry.entry_type = 'grant' then -p_units else p_units end;
    v_spent_delta := case when v_entry.entry_type = 'settlement' then -p_units else 0 end;
    if v_existing.entry_type <> 'reversal' or v_existing.reversal_of <> p_entry_id
      or v_existing.units_delta <> v_delta or v_existing.spent_units_delta <> v_spent_delta
      or v_existing.source_ref is distinct from p_source_ref then
      raise exception 'credit reversal idempotency key conflict' using errcode = '23505';
    end if;
    return query select true, v_account.available_units;
    return;
  end if;
  select coalesce(sum(case when v_entry.entry_type = 'settlement' then abs(entry.spent_units_delta) else abs(entry.units_delta) end), 0)
    into v_reversed from public.credit_ledger_entries entry where entry.reversal_of = p_entry_id;
  if v_reversed + p_units > (case when v_entry.entry_type = 'settlement' then v_entry.spent_units_delta else abs(v_entry.units_delta) end) then
    raise exception 'invalid credit reversal' using errcode = '22023';
  end if;
  v_delta := case when v_entry.entry_type = 'grant' then -p_units else p_units end;
  if v_delta < 0 and v_account.available_units < p_units then raise exception 'credit reversal exceeds available balance' using errcode = 'P0001'; end if;
  insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, spent_units_delta, idempotency_key, reversal_of, source_ref)
    values (v_entry.owner_id, v_entry.scope_kind, v_entry.scope_id, v_entry.unit, 'reversal', v_delta,
      case when v_entry.entry_type = 'settlement' then -p_units else 0 end, p_idempotency_key, p_entry_id, p_source_ref);
  update public.credit_accounts as account set available_units = account.available_units + v_delta,
    spent_units = account.spent_units - case when v_entry.entry_type = 'settlement' then p_units else 0 end, updated_at = now()
    where owner_id = v_entry.owner_id and scope_kind = v_entry.scope_kind and scope_id = v_entry.scope_id and unit = v_entry.unit
    returning account.available_units into v_available;
  return query select false, v_available;
end;
$$;

create or replace function public.release_document_processing_claim(
  p_job_id uuid, p_lease_owner uuid, p_owner_id uuid, p_workspace_id uuid, p_asset_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.storage_processing_jobs%rowtype;
begin
  select job.* into v_job from public.storage_processing_jobs job
    where job.id = p_job_id and job.owner_id = p_owner_id and job.workspace_id = p_workspace_id
      and job.asset_id = p_asset_id and job.job_type = 'document_process'
      and job.status = 'leased' and job.lease_owner = p_lease_owner
    for update;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.storage_assets asset where asset.id = p_asset_id and asset.owner_id = p_owner_id
      and asset.workspace_id = p_workspace_id and asset.kind = 'document'
      and asset.privacy = 'private' and asset.status = 'queued'
  ) then raise exception 'unstarted document asset is not queued' using errcode = '42501'; end if;

  update public.storage_processing_jobs set status = case when error_code is null then 'queued' else 'retryable' end,
    attempts = greatest(attempts - 1, 0), available_at = now(), lease_owner = null,
    lease_expires_at = null, updated_at = now()
    where id = p_job_id;
end;
$$;

create or replace function public.retry_document_processing(
  p_job_id uuid, p_lease_owner uuid, p_owner_id uuid, p_workspace_id uuid, p_asset_id uuid, p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.storage_processing_jobs%rowtype;
  v_asset public.storage_assets%rowtype;
  v_retry boolean;
  v_delay integer;
begin
  if p_error_code is null or p_error_code !~ '^[A-Z0-9_]{1,80}$' then raise exception 'invalid document retry state' using errcode = '22023'; end if;
  select job.* into v_job from public.storage_processing_jobs job
    where job.id = p_job_id and job.owner_id = p_owner_id and job.workspace_id = p_workspace_id
      and job.asset_id = p_asset_id and job.job_type = 'document_process'
      and job.status = 'leased' and job.lease_owner = p_lease_owner and job.lease_expires_at > now()
    for update;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = p_owner_id and asset.workspace_id = p_workspace_id
      and asset.kind = 'document' and asset.privacy = 'private' and asset.status = 'processing'
    for update;
  if not found then raise exception 'document asset is not processing' using errcode = '42501'; end if;

  v_retry := v_job.attempts < v_job.max_attempts;
  v_delay := least(900, 5 * power(2, greatest(v_job.attempts - 1, 0)))::integer;
  update public.storage_processing_jobs set status = case when v_retry then 'retryable' else 'failed' end,
    available_at = case when v_retry then now() + make_interval(secs => v_delay) else available_at end,
    lease_owner = null, lease_expires_at = null, error_code = p_error_code, updated_at = now()
    where id = p_job_id;
  update public.storage_assets set status = case when v_retry then 'queued' else 'failed' end,
    failure_code = p_error_code, updated_at = now()
    where id = p_asset_id;
end;
$$;

create or replace function public.claim_storage_processing_job(p_worker_id uuid, p_lease_seconds integer default 60)
returns setof public.storage_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then raise exception 'invalid worker lease' using errcode = '22023'; end if;
  with exhausted as (
    update public.storage_processing_jobs job set status = 'failed', lease_owner = null, lease_expires_at = null,
      error_code = coalesce(job.error_code, 'LEASE_EXPIRED_MAX_ATTEMPTS'), updated_at = now()
    where job.job_type <> 'document_process' and job.status = 'leased'
      and job.lease_expires_at <= now() and job.attempts >= job.max_attempts
    returning job.owner_id, job.workspace_id, job.asset_id
  )
  update public.storage_assets asset set status = 'failed', failure_code = 'LEASE_EXPIRED_MAX_ATTEMPTS', updated_at = now()
    from exhausted where asset.id = exhausted.asset_id and asset.owner_id = exhausted.owner_id
      and asset.workspace_id = exhausted.workspace_id and asset.status in ('queued', 'processing', 'deleting');

  return query
    with candidate as (
      select job.id from public.storage_processing_jobs job
      where job.job_type <> 'document_process' and job.attempts < job.max_attempts
        and ((job.status in ('queued', 'retryable') and job.available_at <= now())
          or (job.status = 'leased' and job.lease_expires_at < now()))
      order by job.available_at, job.created_at
      for update skip locked
      limit 1
    )
    update public.storage_processing_jobs job
      set status = 'leased', lease_owner = p_worker_id,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempts = job.attempts + 1, updated_at = now()
      from candidate where job.id = candidate.id
      returning job.*;
end;
$$;

create or replace function public.claim_audio_processing_job(p_worker_id uuid, p_lease_seconds integer default 60)
returns setof public.audio_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then raise exception 'invalid audio worker lease' using errcode = '22023'; end if;
  update public.audio_processing_jobs set status = 'failed', lease_owner = null, lease_expires_at = null,
    failure_code = coalesce(failure_code, 'LEASE_EXPIRED_MAX_ATTEMPTS'), updated_at = now()
    where status = 'leased' and lease_expires_at <= now() and attempts >= max_attempts;
  return query
    with candidate as (
      select job.id from public.audio_processing_jobs job
      where job.attempts < job.max_attempts
        and ((job.status in ('queued', 'retryable') and job.available_at <= now())
          or (job.status = 'leased' and job.lease_expires_at < now()))
      order by job.available_at, job.created_at
      for update skip locked
      limit 1
    )
    update public.audio_processing_jobs job
      set status = 'leased', lease_owner = p_worker_id,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempts = job.attempts + 1, updated_at = now()
      from candidate where job.id = candidate.id
      returning job.*;
end;
$$;

create or replace function public.claim_document_processing_job(p_worker_id uuid, p_lease_seconds integer default 180)
returns setof public.storage_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then
    raise exception 'invalid document worker lease' using errcode = '22023';
  end if;
  with exhausted as (
    update public.storage_processing_jobs job set status = 'failed', lease_owner = null, lease_expires_at = null,
      error_code = coalesce(job.error_code, 'LEASE_EXPIRED_MAX_ATTEMPTS'), updated_at = now()
    where job.job_type = 'document_process' and job.status = 'leased'
      and job.lease_expires_at <= now() and job.attempts >= job.max_attempts
    returning job.owner_id, job.workspace_id, job.asset_id
  )
  update public.storage_assets asset set status = 'failed', failure_code = 'LEASE_EXPIRED_MAX_ATTEMPTS', updated_at = now()
    from exhausted where asset.id = exhausted.asset_id and asset.owner_id = exhausted.owner_id
      and asset.workspace_id = exhausted.workspace_id and asset.status in ('queued', 'processing');

  return query
    with candidate as (
      select job.id from public.storage_processing_jobs job
      where job.job_type = 'document_process' and job.attempts < job.max_attempts
        and ((job.status in ('queued', 'retryable') and job.available_at <= now())
          or (job.status = 'leased' and job.lease_expires_at < now()))
      order by job.available_at, job.created_at
      for update skip locked
      limit 1
    )
    update public.storage_processing_jobs job
      set status = 'leased', lease_owner = p_worker_id,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempts = job.attempts + 1, updated_at = now()
      from candidate where job.id = candidate.id
      returning job.*;
end;
$$;

revoke all on function public.retry_document_processing(uuid, uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.retry_document_processing(uuid, uuid, uuid, uuid, uuid, text) to service_role;
revoke all on function public.release_document_processing_claim(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_document_processing_claim(uuid, uuid, uuid, uuid, uuid) to service_role;
