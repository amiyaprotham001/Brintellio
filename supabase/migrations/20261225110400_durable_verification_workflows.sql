alter table public.background_job_type_policies
  drop constraint if exists background_job_type_policies_job_type_check;
alter table public.background_job_type_policies
  add constraint background_job_type_policies_job_type_check check (job_type in (
    'news_ingestion', 'academic_ingestion', 'research', 'document_extraction', 'ocr',
    'ai_processing', 'embeddings', 'audio_generation', 'speech_recognition',
    'digest_generation', 'alerts', 'notifications', 'billing_reconciliation', 'maintenance', 'verification'
  ));

insert into public.background_job_type_policies (job_type)
  values ('verification') on conflict (job_type) do nothing;
update public.background_job_type_policies
  set enabled = true, max_timeout_seconds = 300, max_retries = 2, updated_at = now()
  where job_type = 'verification';

create or replace function public.enqueue_verification_workflow(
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
  if p_owner_id is null or p_idempotency_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$'
    or p_input is null or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text) > 16384
    or jsonb_typeof(p_input -> 'claim') is distinct from 'string'
    or coalesce(length(trim(p_input ->> 'claim')), 0) not between 10 and 2000 then
    raise exception 'invalid verification workflow request' using errcode = '22023';
  end if;

  select id into v_workspace_id from public.personal_workspaces where owner_id = p_owner_id for update;
  if v_workspace_id is null then raise exception 'verification workspace unavailable' using errcode = '42501'; end if;
  if not exists (select 1 from public.background_job_type_policies where job_type = 'verification' and enabled) then
    raise exception 'verification job type unavailable' using errcode = '55000';
  end if;

  select * into v_workflow from public.ai_feature_workflows
    where owner_id = p_owner_id and workspace_id = v_workspace_id
      and feature = 'verify' and idempotency_key = p_idempotency_key for update;
  if found then
    if v_workflow.request_hash <> p_request_hash then raise exception 'verification idempotency conflict' using errcode = '23505'; end if;
    select * into v_job from public.background_jobs
      where owner_id = p_owner_id and workspace_id = v_workspace_id and job_type = 'verification'
        and input_ref ->> 'workflowId' = v_workflow.id::text
      order by created_at desc limit 1;
    if v_job.id is null then raise exception 'verification task has no queued job' using errcode = '55000'; end if;
    return query select v_workflow.id, v_job.id, v_workflow.status;
    return;
  end if;

  if (select count(*) from public.background_jobs job where job.owner_id = p_owner_id
    and job.workspace_id = v_workspace_id and job.status in ('queued', 'running')) >= 5 then
    raise exception 'verification job admission limit reached' using errcode = '54000';
  end if;

  insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, status, input)
    values (p_owner_id, v_workspace_id, 'verify', p_idempotency_key, p_request_hash, 'queued', p_input)
    returning * into v_workflow;

  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_workspace_id, 'verification', jsonb_build_object('workflowId', v_workflow.id),
      'verify:' || v_workflow.id::text, least(policy.max_timeout_seconds, 300), policy.max_retries
    from public.background_job_type_policies policy where policy.job_type = 'verification' and policy.enabled
    returning * into v_job;
  if v_job.id is null then raise exception 'verification job was not enqueued' using errcode = '55000'; end if;
  return query select v_workflow.id, v_job.id, v_workflow.status;
end;
$$;

create or replace function public.set_verification_workflow_state(
  p_workflow_id uuid,
  p_job_id uuid,
  p_worker_id uuid,
  p_status text,
  p_result jsonb default null,
  p_error_code text default null
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('running', 'completed', 'completed_with_limitations', 'failed')
    or (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 524288))
    or (p_status in ('completed', 'completed_with_limitations') and p_result is null)
    or (p_error_code is not null and p_error_code !~ '^[A-Z0-9_]{1,80}$') then
    raise exception 'invalid verification workflow state' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.background_jobs job
    join public.ai_feature_workflows workflow on workflow.id = p_workflow_id
    where job.id = p_job_id and job.job_type = 'verification' and job.status = 'running'
      and job.lease_owner = p_worker_id and job.lease_expires_at > now() and not job.cancellation_requested
      and job.owner_id = workflow.owner_id and job.workspace_id = workflow.workspace_id
      and workflow.feature = 'verify' and job.input_ref ->> 'workflowId' = p_workflow_id::text
  ) then return false; end if;

  update public.ai_feature_workflows set status = p_status,
    result = coalesce(p_result, result), error_code = p_error_code, updated_at = now()
    where id = p_workflow_id and feature = 'verify' and status in ('submitted', 'queued', 'running');
  return found;
end;
$$;

revoke all on function public.enqueue_verification_workflow(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.set_verification_workflow_state(uuid, uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.enqueue_verification_workflow(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.set_verification_workflow_state(uuid, uuid, uuid, text, jsonb, text) to service_role;
