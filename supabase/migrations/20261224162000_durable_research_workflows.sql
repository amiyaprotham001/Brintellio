create table if not exists public.ai_feature_workflow_retries (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references public.ai_feature_workflows (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique (owner_id, workflow_id, idempotency_key)
);

create index if not exists ai_feature_workflow_retries_workflow_idx
  on public.ai_feature_workflow_retries (owner_id, workflow_id, created_at desc);

alter table public.ai_feature_workflow_retries enable row level security;
revoke all on public.ai_feature_workflow_retries from public, anon, authenticated;
grant all on public.ai_feature_workflow_retries to service_role;

update public.background_job_type_policies
  set enabled = true, max_timeout_seconds = 300, max_retries = 2, updated_at = now()
  where job_type = 'research';

create or replace function public.enqueue_research_workflow(
  p_owner_id uuid,
  p_idempotency_key uuid,
  p_request_hash text,
  p_input jsonb
) returns table (workflow_id uuid, job_id uuid, status text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_workflow public.ai_feature_workflows%rowtype;
  v_job public.background_jobs%rowtype;
begin
  if p_owner_id is null or p_idempotency_key is null or p_request_hash !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_input) <> 'object' or octet_length(p_input::text) > 131072 then
    raise exception 'invalid research workflow request' using errcode = '22023';
  end if;

  select id into v_workspace_id from public.personal_workspaces where owner_id = p_owner_id for update;
  if v_workspace_id is null then raise exception 'research workspace unavailable' using errcode = '42501'; end if;
  if not exists (select 1 from public.background_job_type_policies where job_type = 'research' and enabled) then
    raise exception 'research job type unavailable' using errcode = '55000';
  end if;

  select * into v_workflow from public.ai_feature_workflows
    where owner_id = p_owner_id and workspace_id = v_workspace_id
      and feature = 'research' and idempotency_key = p_idempotency_key for update;
  if found then
    if v_workflow.request_hash <> p_request_hash then raise exception 'research idempotency conflict' using errcode = '23505'; end if;
    select * into v_job from public.background_jobs
      where owner_id = p_owner_id and workspace_id = v_workspace_id and job_type = 'research'
        and input_ref ->> 'workflowId' = v_workflow.id::text
      order by created_at desc limit 1;
    return query select v_workflow.id, v_job.id, v_workflow.status;
    return;
  end if;

  if (select count(*) from public.background_jobs job where job.owner_id = p_owner_id
    and job.workspace_id = v_workspace_id and job.status in ('queued', 'running')) >= 5 then
    raise exception 'research job admission limit reached' using errcode = '54000';
  end if;

  insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, status, input)
    values (p_owner_id, v_workspace_id, 'research', p_idempotency_key, p_request_hash, 'queued', p_input)
    returning * into v_workflow;

  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_workspace_id, 'research', jsonb_build_object('workflowId', v_workflow.id),
      'research:' || v_workflow.id::text, least(policy.max_timeout_seconds, 300), policy.max_retries
    from public.background_job_type_policies policy where policy.job_type = 'research' and policy.enabled
    returning * into v_job;

  if v_job.id is null then raise exception 'research job was not enqueued' using errcode = '55000'; end if;
  return query select v_workflow.id, v_job.id, v_workflow.status;
end;
$$;

create or replace function public.request_research_retry(
  p_owner_id uuid,
  p_workflow_id uuid,
  p_idempotency_key uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_workflow public.ai_feature_workflows%rowtype;
  v_workspace_id uuid;
  v_job_id uuid;
  v_retry_count integer;
  v_max_retries integer;
begin
  select workspace_id into v_workspace_id from public.ai_feature_workflows
    where id = p_workflow_id and owner_id = p_owner_id and feature = 'research';
  if v_workspace_id is null then return null; end if;
  perform 1 from public.personal_workspaces where id = v_workspace_id and owner_id = p_owner_id for update;
  if not found then return null; end if;

  select * into v_workflow from public.ai_feature_workflows
    where id = p_workflow_id and owner_id = p_owner_id and feature = 'research' for update;
  if not found then return null; end if;
  if p_idempotency_key is null then raise exception 'retry idempotency key required' using errcode = '22023'; end if;
  if exists (select 1 from public.ai_feature_workflow_retries
    where owner_id = p_owner_id and workflow_id = p_workflow_id and idempotency_key = p_idempotency_key) then
    return p_workflow_id;
  end if;
  if v_workflow.status not in ('failed', 'completed_with_limitations') then return p_workflow_id; end if;

  select count(*)::integer into v_retry_count from public.ai_feature_workflow_retries
    where owner_id = p_owner_id and workflow_id = p_workflow_id;
  select max_retries into v_max_retries from public.background_job_type_policies where job_type = 'research' and enabled;
  if v_max_retries is null or v_retry_count >= 3 then return p_workflow_id; end if;
  v_workspace_id := v_workflow.workspace_id;
  if (select count(*) from public.background_jobs job where job.owner_id = p_owner_id
    and job.workspace_id = v_workspace_id and job.status in ('queued', 'running')) >= 5 then
    raise exception 'research job admission limit reached' using errcode = '54000';
  end if;

  insert into public.ai_feature_workflow_retries (workflow_id, owner_id, idempotency_key)
    values (p_workflow_id, p_owner_id, p_idempotency_key);
  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_workspace_id, 'research', jsonb_build_object('workflowId', p_workflow_id),
      'research:' || p_workflow_id::text || ':retry:' || p_idempotency_key::text,
      least(policy.max_timeout_seconds, 300), policy.max_retries
    from public.background_job_type_policies policy where policy.job_type = 'research' and policy.enabled
    returning id into v_job_id;
  if v_job_id is null then raise exception 'research retry was not enqueued' using errcode = '55000'; end if;

  update public.ai_feature_workflows set status = 'queued', result = null, error_code = null, updated_at = now()
    where id = p_workflow_id and owner_id = p_owner_id;
  return p_workflow_id;
end;
$$;

create or replace function public.cancel_research_workflow(p_owner_id uuid, p_workflow_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_workflow public.ai_feature_workflows%rowtype;
begin
  select * into v_workflow from public.ai_feature_workflows
    where id = p_workflow_id and owner_id = p_owner_id and feature = 'research' for update;
  if not found then return null; end if;
  if v_workflow.status in ('submitted', 'queued', 'running', 'retrieving_sources', 'analyzing_evidence', 'preparing_report') then
    update public.ai_feature_workflows set status = 'cancelled', error_code = null, updated_at = now()
      where id = p_workflow_id and owner_id = p_owner_id;
    update public.background_jobs set status = case when status = 'queued' then 'cancelled' else status end,
      cancellation_requested = case when status = 'running' then true else cancellation_requested end,
      finished_at = case when status = 'queued' then now() else finished_at end, updated_at = now()
      where owner_id = p_owner_id and job_type = 'research' and input_ref ->> 'workflowId' = p_workflow_id::text
        and status in ('queued', 'running');
  end if;
  return p_workflow_id;
end;
$$;

create or replace function public.set_research_workflow_state(
  p_workflow_id uuid,
  p_job_id uuid,
  p_status text,
  p_result jsonb default null,
  p_error_code text default null
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_status not in ('running', 'retrieving_sources', 'analyzing_evidence', 'preparing_report', 'completed', 'completed_with_limitations', 'failed')
    or (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 524288))
    or (p_status in ('completed', 'completed_with_limitations') and p_result is null)
    or (p_error_code is not null and p_error_code !~ '^[A-Z0-9_]{1,80}$') then
    raise exception 'invalid research workflow state' using errcode = '22023';
  end if;
  if not exists (select 1 from public.background_jobs job where job.id = p_job_id
    and job.job_type = 'research' and job.status = 'running' and not job.cancellation_requested
    and job.input_ref ->> 'workflowId' = p_workflow_id::text) then return false; end if;

  update public.ai_feature_workflows set status = p_status,
    result = coalesce(p_result, result), error_code = p_error_code, updated_at = now()
    where id = p_workflow_id and feature = 'research'
      and status in ('submitted', 'queued', 'running', 'retrieving_sources', 'analyzing_evidence', 'preparing_report');
  return found;
end;
$$;

revoke all on function public.enqueue_research_workflow(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.request_research_retry(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancel_research_workflow(uuid, uuid) from public, anon, authenticated;
revoke all on function public.set_research_workflow_state(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.enqueue_research_workflow(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.request_research_retry(uuid, uuid, uuid) to service_role;
grant execute on function public.cancel_research_workflow(uuid, uuid) to service_role;
grant execute on function public.set_research_workflow_state(uuid, uuid, text, jsonb, text) to service_role;
