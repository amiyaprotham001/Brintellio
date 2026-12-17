create table if not exists public.background_job_type_policies (
  job_type text primary key check (job_type in (
    'news_ingestion', 'academic_ingestion', 'research', 'document_extraction', 'ocr',
    'ai_processing', 'embeddings', 'audio_generation', 'speech_recognition',
    'digest_generation', 'alerts', 'notifications', 'billing_reconciliation', 'maintenance'
  )),
  enabled boolean not null default false,
  max_timeout_seconds integer not null default 60 check (max_timeout_seconds between 1 and 600),
  max_retries integer not null default 3 check (max_retries between 0 and 5),
  updated_at timestamptz not null default now()
);

insert into public.background_job_type_policies (job_type) values
  ('news_ingestion'), ('academic_ingestion'), ('research'), ('document_extraction'), ('ocr'),
  ('ai_processing'), ('embeddings'), ('audio_generation'), ('speech_recognition'),
  ('digest_generation'), ('alerts'), ('notifications'), ('billing_reconciliation'), ('maintenance')
on conflict (job_type) do nothing;

create table if not exists public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete set null,
  workspace_id uuid references public.personal_workspaces (id) on delete set null,
  job_type text not null references public.background_job_type_policies (job_type),
  input_ref jsonb not null check (jsonb_typeof(input_ref) = 'object' and octet_length(input_ref::text) <= 8192),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled', 'dead_letter')),
  progress jsonb not null default '{"completed":0,"total":null}'::jsonb check (jsonb_typeof(progress) = 'object' and octet_length(progress::text) <= 2048),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 160),
  retry_count integer not null default 0 check (retry_count between 0 and 5),
  attempts integer not null default 0 check (attempts between 0 and 6),
  max_retries integer not null default 3 check (max_retries between 0 and 5),
  timeout_seconds integer not null check (timeout_seconds between 1 and 600),
  result_ref jsonb check (result_ref is null or (jsonb_typeof(result_ref) = 'object' and octet_length(result_ref::text) <= 4096)),
  error_category text check (error_category is null or error_category in (
    'timeout', 'transient_provider', 'permanent_provider', 'invalid_input', 'unauthorized',
    'resource_limit', 'worker_crash', 'cancelled', 'internal'
  )),
  available_at timestamptz not null default now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  cancellation_requested boolean not null default false,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((owner_id is null) = (workspace_id is null)),
  check ((status = 'running') = (lease_owner is not null and lease_expires_at is not null)),
  check (attempts <= max_retries + 1)
);

create unique index if not exists background_jobs_idempotency_idx
  on public.background_jobs (
    (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    job_type, idempotency_key
  );
create index if not exists background_jobs_claim_idx
  on public.background_jobs (available_at, created_at, id)
  where status = 'queued';
create index if not exists background_jobs_owner_recent_idx
  on public.background_jobs (owner_id, workspace_id, created_at desc, id desc);
create index if not exists background_jobs_expired_lease_idx
  on public.background_jobs (lease_expires_at)
  where status = 'running';

create table if not exists public.background_job_effect_ledger (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.background_jobs (id) on delete cascade,
  effect_type text not null check (effect_type in ('credit_charge', 'provider_charge', 'notification', 'external_mutation')),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  effect_ref jsonb not null default '{}'::jsonb check (jsonb_typeof(effect_ref) = 'object' and octet_length(effect_ref::text) <= 2048),
  created_at timestamptz not null default now(),
  unique (effect_type, idempotency_key)
);
create index if not exists background_job_effects_job_idx on public.background_job_effect_ledger (job_id);

create table if not exists public.background_worker_claim_lock (
  singleton_id smallint primary key check (singleton_id = 1)
);
insert into public.background_worker_claim_lock (singleton_id) values (1) on conflict do nothing;

create table if not exists public.background_job_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  job_type text not null references public.background_job_type_policies (job_type),
  schedule_key text not null check (char_length(schedule_key) between 1 and 120),
  input_ref jsonb not null check (jsonb_typeof(input_ref) = 'object' and octet_length(input_ref::text) <= 8192),
  interval_seconds integer not null check (interval_seconds between 60 and 2678400),
  misfire_policy text not null default 'coalesce' check (misfire_policy in ('coalesce', 'skip')),
  enabled boolean not null default true,
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, workspace_id, schedule_key)
);
create index if not exists background_job_schedules_due_idx
  on public.background_job_schedules (next_run_at, id)
  where enabled;

alter table public.background_job_type_policies enable row level security;
alter table public.background_jobs enable row level security;
alter table public.background_job_effect_ledger enable row level security;
alter table public.background_job_schedules enable row level security;

revoke all on public.background_job_type_policies, public.background_jobs,
  public.background_job_effect_ledger, public.background_job_schedules from public, anon, authenticated;
revoke all on public.background_worker_claim_lock from public, anon, authenticated;
grant select on public.background_jobs, public.background_job_schedules to authenticated;
grant all on public.background_job_type_policies, public.background_jobs,
  public.background_job_effect_ledger, public.background_job_schedules to service_role;
grant all on public.background_worker_claim_lock to service_role;

create policy "Owners can read their background jobs"
  on public.background_jobs for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their background schedules"
  on public.background_job_schedules for select to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.create_background_job(
  p_workspace_id uuid,
  p_job_type text,
  p_input_ref jsonb,
  p_idempotency_key text,
  p_timeout_seconds integer default 60
) returns public.background_jobs
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_owner_id uuid := auth.uid();
  v_policy public.background_job_type_policies%rowtype;
  v_job public.background_jobs%rowtype;
  v_active_count integer;
begin
  if v_owner_id is null then raise exception 'job authentication required' using errcode = '42501'; end if;
  select * into v_policy from public.background_job_type_policies where job_type = p_job_type and enabled;
  if not found then raise exception 'job type unavailable' using errcode = '55000'; end if;
  perform 1 from public.personal_workspaces
    where id = p_workspace_id and owner_id = v_owner_id for update;
  if not found then raise exception 'workspace unavailable' using errcode = '42501'; end if;
  if p_timeout_seconds < 1 or p_timeout_seconds > v_policy.max_timeout_seconds then
    raise exception 'job timeout outside configured limit' using errcode = '22023';
  end if;
  if jsonb_typeof(p_input_ref) <> 'object' or octet_length(p_input_ref::text) > 8192 then
    raise exception 'invalid job input reference' using errcode = '22023';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 160 then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;
  if p_input_ref ?| array['accessToken', 'apiKey', 'authorization', 'documentText', 'prompt', 'refreshToken', 'secret'] then
    raise exception 'job input must contain references, not secrets or private content' using errcode = '22023';
  end if;

  select * into v_job from public.background_jobs
    where owner_id = v_owner_id and workspace_id = p_workspace_id
      and job_type = p_job_type and idempotency_key = p_idempotency_key;
  if found then return v_job; end if;
  select count(*)::integer into v_active_count from public.background_jobs
    where owner_id = v_owner_id and workspace_id = p_workspace_id and status in ('queued', 'running');
  if v_active_count >= 5 then raise exception 'workspace job admission limit reached' using errcode = '54000'; end if;

  insert into public.background_jobs (
    owner_id, workspace_id, job_type, input_ref, idempotency_key,
    timeout_seconds, max_retries
  ) values (
    v_owner_id, p_workspace_id, p_job_type, p_input_ref, p_idempotency_key,
    p_timeout_seconds, v_policy.max_retries
  ) on conflict (
    (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    job_type, idempotency_key
  ) do nothing
  returning * into v_job;

  if not found then
    select * into v_job from public.background_jobs
    where owner_id = v_owner_id and workspace_id = p_workspace_id
      and job_type = p_job_type and idempotency_key = p_idempotency_key;
  end if;
  return v_job;
end;
$$;

create or replace function public.cancel_background_job(p_job_id uuid)
returns public.background_jobs
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_job public.background_jobs%rowtype;
begin
  update public.background_jobs
    set status = case when status = 'queued' then 'cancelled' else status end,
        cancellation_requested = case when status = 'running' then true else cancellation_requested end,
        finished_at = case when status = 'queued' then now() else finished_at end,
        updated_at = now()
    where id = p_job_id and owner_id = auth.uid() and status in ('queued', 'running')
    returning * into v_job;
  if not found then
    select * into v_job from public.background_jobs where id = p_job_id and owner_id = auth.uid();
  end if;
  return v_job;
end;
$$;

create or replace function public.claim_background_job(p_worker_id uuid, p_job_types text[])
returns setof public.background_jobs
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_lock smallint;
begin
  if p_worker_id is null or p_job_types is null or cardinality(p_job_types) = 0 then raise exception 'worker id and job types required' using errcode = '22023'; end if;
  select singleton_id into v_lock from public.background_worker_claim_lock
    where singleton_id = 1 for update skip locked;
  if not found then return; end if;

  update public.background_jobs
    set status = case
          when cancellation_requested then 'cancelled'
          when attempts >= max_retries + 1 then 'dead_letter'
          else 'queued'
        end,
        retry_count = case when cancellation_requested then retry_count else least(retry_count + 1, 5) end,
        error_category = case when cancellation_requested then 'cancelled' else 'worker_crash' end,
        available_at = now(), lease_owner = null, lease_expires_at = null,
        finished_at = case when cancellation_requested or attempts >= max_retries + 1 then now() else null end,
        updated_at = now()
    where status = 'running' and lease_expires_at <= now();

  if exists (select 1 from public.background_jobs where status = 'running' and lease_expires_at > now()) then
    return;
  end if;

  return query
    with candidate as (
      select job.id from public.background_jobs job
      join public.background_job_type_policies policy on policy.job_type = job.job_type and policy.enabled
      where job.status = 'queued' and job.available_at <= now()
        and job.attempts < job.max_retries + 1 and job.job_type = any(p_job_types)
      order by job.available_at, job.created_at, job.id
      for update of job skip locked
      limit 1
    )
    update public.background_jobs job
      set status = 'running', attempts = job.attempts + 1,
          lease_owner = p_worker_id,
          lease_expires_at = now() + make_interval(secs => job.timeout_seconds + 15),
          started_at = coalesce(job.started_at, now()), updated_at = now()
      from candidate
      where job.id = candidate.id
      returning job.*;
end;
$$;

create or replace function public.heartbeat_background_job(
  p_job_id uuid, p_worker_id uuid, p_progress jsonb
) returns table (cancel_requested boolean)
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if jsonb_typeof(p_progress) <> 'object' or octet_length(p_progress::text) > 2048 then
    raise exception 'invalid job progress' using errcode = '22023';
  end if;
  return query
    update public.background_jobs job
      set progress = p_progress,
          lease_expires_at = now() + make_interval(secs => job.timeout_seconds + 15),
          updated_at = now()
      where job.id = p_job_id and job.status = 'running' and job.lease_owner = p_worker_id
      returning job.cancellation_requested;
end;
$$;

create or replace function public.complete_background_job(
  p_job_id uuid, p_worker_id uuid, p_result_ref jsonb
) returns public.background_jobs
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_job public.background_jobs%rowtype;
begin
  if p_result_ref is not null and (jsonb_typeof(p_result_ref) <> 'object' or octet_length(p_result_ref::text) > 4096) then
    raise exception 'invalid job result reference' using errcode = '22023';
  end if;
  update public.background_jobs
    set status = case when cancellation_requested then 'cancelled' else 'succeeded' end,
        result_ref = case when cancellation_requested then null else p_result_ref end,
        error_category = case when cancellation_requested then 'cancelled' else null end,
        lease_owner = null, lease_expires_at = null, finished_at = now(), updated_at = now()
    where id = p_job_id and status = 'running' and lease_owner = p_worker_id
    returning * into v_job;
  return v_job;
end;
$$;

create or replace function public.fail_background_job(
  p_job_id uuid, p_worker_id uuid, p_error_category text, p_retryable boolean,
  p_backoff_seconds integer default 1
) returns public.background_jobs
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_job public.background_jobs%rowtype;
begin
  if p_error_category not in ('timeout', 'transient_provider', 'permanent_provider', 'invalid_input', 'unauthorized', 'resource_limit', 'worker_crash', 'cancelled', 'internal')
    or p_backoff_seconds < 0 or p_backoff_seconds > 3600 then
    raise exception 'invalid job failure' using errcode = '22023';
  end if;
  update public.background_jobs
    set status = case
          when cancellation_requested or p_error_category = 'cancelled' then 'cancelled'
          when p_retryable and retry_count < max_retries then 'queued'
          when p_retryable then 'dead_letter'
          else 'failed'
        end,
        retry_count = case when p_retryable and not cancellation_requested and retry_count < max_retries then retry_count + 1 else retry_count end,
        available_at = case when p_retryable and not cancellation_requested and retry_count < max_retries then now() + make_interval(secs => p_backoff_seconds) else available_at end,
        error_category = case when cancellation_requested then 'cancelled' else p_error_category end,
        lease_owner = null, lease_expires_at = null,
        finished_at = case when cancellation_requested or not p_retryable or retry_count >= max_retries then now() else null end,
        updated_at = now()
    where id = p_job_id and status = 'running' and lease_owner = p_worker_id
    returning * into v_job;
  return v_job;
end;
$$;

create or replace function public.record_background_job_effect_once(
  p_job_id uuid, p_worker_id uuid, p_effect_type text,
  p_idempotency_key text, p_effect_ref jsonb default '{}'::jsonb
) returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_inserted uuid;
begin
  if not exists (
    select 1 from public.background_jobs
    where id = p_job_id and status = 'running' and lease_owner = p_worker_id
      and not cancellation_requested
  ) then raise exception 'job lease unavailable' using errcode = '42501'; end if;
  insert into public.background_job_effect_ledger (job_id, effect_type, idempotency_key, effect_ref)
    values (p_job_id, p_effect_type, p_idempotency_key, coalesce(p_effect_ref, '{}'::jsonb))
    on conflict (effect_type, idempotency_key) do nothing
    returning id into v_inserted;
  return v_inserted is not null;
end;
$$;

create or replace function public.create_background_job_schedule(
  p_workspace_id uuid, p_job_type text, p_schedule_key text, p_input_ref jsonb,
  p_interval_seconds integer, p_misfire_policy text default 'coalesce'
) returns public.background_job_schedules
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_owner_id uuid := auth.uid();
  v_schedule public.background_job_schedules%rowtype;
  v_schedule_count integer;
begin
  if v_owner_id is null then raise exception 'job authentication required' using errcode = '42501'; end if;
  if not exists (select 1 from public.background_job_type_policies where job_type = p_job_type and enabled) then
    raise exception 'job type unavailable' using errcode = '55000';
  end if;
  perform 1 from public.personal_workspaces
    where id = p_workspace_id and owner_id = v_owner_id for update;
  if not found then raise exception 'workspace unavailable' using errcode = '42501'; end if;
  if p_interval_seconds not between 60 and 2678400 or p_misfire_policy not in ('coalesce', 'skip')
    or jsonb_typeof(p_input_ref) <> 'object' or octet_length(p_input_ref::text) > 8192
    or p_schedule_key is null or char_length(p_schedule_key) not between 1 and 120 then
    raise exception 'invalid job schedule' using errcode = '22023';
  end if;
  if p_input_ref ?| array['accessToken', 'apiKey', 'authorization', 'documentText', 'prompt', 'refreshToken', 'secret'] then
    raise exception 'schedule input must contain references, not secrets or private content' using errcode = '22023';
  end if;
  select * into v_schedule from public.background_job_schedules
    where owner_id = v_owner_id and workspace_id = p_workspace_id and schedule_key = p_schedule_key;
  if found then return v_schedule; end if;
  select count(*)::integer into v_schedule_count from public.background_job_schedules
    where owner_id = v_owner_id and workspace_id = p_workspace_id and enabled;
  if v_schedule_count >= 20 then raise exception 'workspace schedule admission limit reached' using errcode = '54000'; end if;
  insert into public.background_job_schedules (
    owner_id, workspace_id, job_type, schedule_key, input_ref,
    interval_seconds, misfire_policy, next_run_at
  ) values (
    v_owner_id, p_workspace_id, p_job_type, p_schedule_key, p_input_ref,
    p_interval_seconds, p_misfire_policy, now() + make_interval(secs => p_interval_seconds)
  ) on conflict (owner_id, workspace_id, schedule_key) do nothing
  returning * into v_schedule;
  if not found then
    select * into v_schedule from public.background_job_schedules
      where owner_id = v_owner_id and workspace_id = p_workspace_id and schedule_key = p_schedule_key;
  end if;
  return v_schedule;
end;
$$;

create or replace function public.cancel_background_job_schedule(p_schedule_id uuid)
returns boolean
language sql security definer set search_path = pg_catalog, public
as $$
  update public.background_job_schedules
    set enabled = false, updated_at = now()
    where id = p_schedule_id and owner_id = auth.uid() and enabled
  returning true;
$$;

create or replace function public.enqueue_due_background_schedules(p_batch_size integer default 10, p_job_types text[] default null)
returns integer
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_schedule public.background_job_schedules%rowtype;
  v_slot timestamptz;
  v_due_count integer := 0;
  v_inserted integer;
begin
  if p_batch_size not between 1 and 25 then raise exception 'invalid schedule batch size' using errcode = '22023'; end if;
  if p_job_types is null or cardinality(p_job_types) = 0 then return 0; end if;
  for v_schedule in
    select schedule.* from public.background_job_schedules schedule
    join public.background_job_type_policies policy on policy.job_type = schedule.job_type and policy.enabled
    where schedule.enabled and schedule.next_run_at <= now() and schedule.job_type = any(p_job_types)
    order by schedule.next_run_at, schedule.id
    for update of schedule skip locked
    limit p_batch_size
  loop
    v_slot := v_schedule.next_run_at;
    if v_schedule.misfire_policy = 'coalesce'
      or now() - v_slot < make_interval(secs => v_schedule.interval_seconds) then
      insert into public.background_jobs (
        owner_id, workspace_id, job_type, input_ref, idempotency_key,
        timeout_seconds, max_retries
      )
      select v_schedule.owner_id, v_schedule.workspace_id, v_schedule.job_type,
        v_schedule.input_ref,
        'schedule:' || v_schedule.id::text || ':' || to_char(v_slot at time zone 'UTC', 'YYYYMMDDHH24MISSMS'),
        least(policy.max_timeout_seconds, 60), policy.max_retries
      from public.background_job_type_policies policy
      where policy.job_type = v_schedule.job_type and policy.enabled
      on conflict (
        (coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid)),
        (coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid)),
        job_type, idempotency_key
      ) do nothing;
      get diagnostics v_inserted = row_count;
      v_due_count := v_due_count + v_inserted;
    end if;
    update public.background_job_schedules schedule
      set last_run_at = v_slot,
          next_run_at = v_slot + make_interval(secs => v_schedule.interval_seconds)
            * (floor(extract(epoch from (now() - v_slot)) / v_schedule.interval_seconds)::integer + 1),
          updated_at = now()
      where schedule.id = v_schedule.id;
  end loop;
  return v_due_count;
end;
$$;

create or replace function public.background_job_queue_metrics(p_job_types text[])
returns table (
  queued_count bigint,
  running_count bigint,
  expired_lease_count bigint,
  dead_letter_count bigint,
  oldest_queued_seconds double precision
)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select
    count(*) filter (where status = 'queued'),
    count(*) filter (where status = 'running'),
    count(*) filter (where status = 'running' and lease_expires_at <= now()),
    count(*) filter (where status = 'dead_letter'),
    extract(epoch from (now() - (min(available_at) filter (where status = 'queued'))))
  from public.background_jobs
  where job_type = any(p_job_types);
$$;

revoke all on function public.create_background_job(uuid, text, jsonb, text, integer) from public, anon;
revoke all on function public.cancel_background_job(uuid) from public, anon;
revoke all on function public.claim_background_job(uuid, text[]) from public, anon, authenticated;
revoke all on function public.heartbeat_background_job(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.complete_background_job(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.fail_background_job(uuid, uuid, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.record_background_job_effect_once(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.create_background_job_schedule(uuid, text, text, jsonb, integer, text) from public, anon;
revoke all on function public.cancel_background_job_schedule(uuid) from public, anon;
revoke all on function public.enqueue_due_background_schedules(integer, text[]) from public, anon, authenticated;
revoke all on function public.background_job_queue_metrics(text[]) from public, anon, authenticated;

grant execute on function public.create_background_job(uuid, text, jsonb, text, integer) to authenticated;
grant execute on function public.cancel_background_job(uuid) to authenticated;
grant execute on function public.create_background_job_schedule(uuid, text, text, jsonb, integer, text) to authenticated;
grant execute on function public.cancel_background_job_schedule(uuid) to authenticated;
grant execute on function public.claim_background_job(uuid, text[]) to service_role;
grant execute on function public.heartbeat_background_job(uuid, uuid, jsonb) to service_role;
grant execute on function public.complete_background_job(uuid, uuid, jsonb) to service_role;
grant execute on function public.fail_background_job(uuid, uuid, text, boolean, integer) to service_role;
grant execute on function public.record_background_job_effect_once(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.enqueue_due_background_schedules(integer, text[]) to service_role;
grant execute on function public.background_job_queue_metrics(text[]) to service_role;
