alter table public.background_job_type_policies
  drop constraint if exists background_job_type_policies_job_type_check;
alter table public.background_job_type_policies
  add constraint background_job_type_policies_job_type_check check (job_type in (
    'news_ingestion', 'academic_ingestion', 'research', 'document_extraction', 'ocr',
    'ai_processing', 'embeddings', 'audio_generation', 'speech_recognition',
    'digest_generation', 'alerts', 'notifications', 'billing_reconciliation', 'maintenance',
    'verification', 'assistant', 'translation'
  ));

insert into public.background_job_type_policies (job_type) values ('assistant'), ('translation')
  on conflict (job_type) do nothing;
update public.background_job_type_policies
  set enabled = true, max_timeout_seconds = 180, max_retries = 2, updated_at = now()
  where job_type in ('assistant', 'translation');

create or replace function public.create_ai_assistant_conversation(
  p_owner_id uuid,
  p_creation_key uuid,
  p_creation_hash text,
  p_context_type text,
  p_context_refs jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_workspace_id uuid;
  v_conversation public.ai_assistant_conversations%rowtype;
  v_reference jsonb;
  v_id uuid;
  v_title text;
  v_canonical_refs jsonb := '[]'::jsonb;
begin
  if p_owner_id is null or p_creation_key is null or p_creation_hash is null or p_creation_hash !~ '^[0-9a-f]{64}$'
    or p_context_type is null or p_context_type not in ('general', 'documents') or p_context_refs is null or jsonb_typeof(p_context_refs) <> 'array'
    or octet_length(p_context_refs::text) > 32768 or jsonb_array_length(p_context_refs) > 50 then
    raise exception 'invalid assistant conversation' using errcode = '22023';
  end if;
  select id into v_workspace_id from public.personal_workspaces where owner_id = p_owner_id for update;
  if v_workspace_id is null then raise exception 'assistant workspace unavailable' using errcode = '42501'; end if;
  select * into v_conversation from public.ai_assistant_conversations
    where owner_id = p_owner_id and workspace_id = v_workspace_id and creation_key = p_creation_key for update;
  if found then
    if v_conversation.creation_hash <> p_creation_hash then raise exception 'assistant idempotency conflict' using errcode = '23505'; end if;
    return v_conversation.id;
  end if;

  for v_reference in select value from jsonb_array_elements(p_context_refs)
  loop
    if jsonb_typeof(v_reference) <> 'object' or v_reference ->> 'type' <> 'document'
      or coalesce(length(v_reference ->> 'id'), 0) > 300 or coalesce(length(v_reference ->> 'title'), 0) not between 1 and 500 then
      raise exception 'invalid assistant context reference' using errcode = '22023';
    end if;
    begin v_id := (v_reference ->> 'id')::uuid;
    exception when invalid_text_representation then raise exception 'invalid assistant context reference' using errcode = '22023'; end;
    select original_filename into v_title from public.storage_assets
      where id = v_id and owner_id = p_owner_id and workspace_id = v_workspace_id
        and kind = 'document' and privacy = 'private' and status = 'ready';
    if v_title is null then raise exception 'assistant context unavailable' using errcode = '42501'; end if;
    if v_canonical_refs @> jsonb_build_array(jsonb_build_object('type', 'document', 'id', v_id::text)) then
      raise exception 'duplicate assistant context reference' using errcode = '22023';
    end if;
    v_canonical_refs := v_canonical_refs || jsonb_build_array(jsonb_build_object('type', 'document', 'id', v_id, 'title', left(v_title, 500)));
  end loop;
  insert into public.ai_assistant_conversations (owner_id, workspace_id, creation_key, creation_hash, context_type, context_refs, title)
    values (p_owner_id, v_workspace_id, p_creation_key, p_creation_hash, p_context_type, v_canonical_refs, 'New conversation')
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.enqueue_assistant_workflow(
  p_owner_id uuid,
  p_conversation_id uuid,
  p_idempotency_key uuid,
  p_request_hash text,
  p_input jsonb
) returns table (workflow_id uuid, job_id uuid, status text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_conversation public.ai_assistant_conversations%rowtype;
  v_workflow public.ai_feature_workflows%rowtype;
  v_job public.background_jobs%rowtype;
  v_content text;
begin
  if p_owner_id is null or p_idempotency_key is null or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_input) <> 'object' or octet_length(p_input::text) > 16384
    or jsonb_typeof(p_input -> 'content') is distinct from 'string'
    or coalesce(length(trim(p_input ->> 'content')), 0) not between 1 and 4000 then
    raise exception 'invalid assistant workflow request' using errcode = '22023';
  end if;
  perform 1 from public.personal_workspaces where id = (select workspace_id from public.ai_assistant_conversations where id = p_conversation_id and owner_id = p_owner_id) and owner_id = p_owner_id for update;
  if not found then raise exception 'assistant workspace unavailable' using errcode = '42501'; end if;
  select * into v_conversation from public.ai_assistant_conversations
    where id = p_conversation_id and owner_id = p_owner_id for update;
  if not found then raise exception 'assistant conversation unavailable' using errcode = '42501'; end if;
  if p_input ->> 'contextType' is distinct from v_conversation.context_type
    or p_input -> 'contextRefs' is distinct from v_conversation.context_refs then
    raise exception 'assistant context changed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.background_job_type_policies where job_type = 'assistant' and enabled) then
    raise exception 'assistant job type unavailable' using errcode = '55000';
  end if;
  select * into v_workflow from public.ai_feature_workflows
    where owner_id = p_owner_id and workspace_id = v_conversation.workspace_id
      and feature = 'assistant' and idempotency_key = p_idempotency_key for update;
  if found then
    if v_workflow.request_hash <> p_request_hash then raise exception 'assistant idempotency conflict' using errcode = '23505'; end if;
    select * into v_job from public.background_jobs where owner_id = p_owner_id and workspace_id = v_conversation.workspace_id
      and job_type = 'assistant' and input_ref ->> 'workflowId' = v_workflow.id::text order by created_at desc limit 1;
    if v_job.id is null then raise exception 'assistant task has no queued job' using errcode = '55000'; end if;
    return query select v_workflow.id, v_job.id, v_workflow.status;
    return;
  end if;
  if (select count(*) from public.background_jobs job where job.owner_id = p_owner_id
      and job.workspace_id = v_conversation.workspace_id and job.status in ('queued', 'running')) >= 5 then
    raise exception 'assistant job admission limit reached' using errcode = '54000';
  end if;
  insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, status, input)
    values (p_owner_id, v_conversation.workspace_id, 'assistant', p_idempotency_key, p_request_hash, 'queued',
      p_input || jsonb_build_object('conversationId', p_conversation_id)) returning * into v_workflow;
  v_content := p_input ->> 'content';
  insert into public.ai_assistant_messages (owner_id, workspace_id, conversation_id, request_key, role, content)
    values (p_owner_id, v_conversation.workspace_id, p_conversation_id, p_idempotency_key, 'user', v_content);
  update public.ai_assistant_conversations set
    title = case when title = 'New conversation' then left(v_content, 80) else title end,
    updated_at = now() where id = p_conversation_id and owner_id = p_owner_id;
  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_conversation.workspace_id, 'assistant', jsonb_build_object('workflowId', v_workflow.id),
      'assistant:' || v_workflow.id::text, least(policy.max_timeout_seconds, 180), policy.max_retries
      from public.background_job_type_policies policy where policy.job_type = 'assistant' and policy.enabled returning * into v_job;
  if v_job.id is null then raise exception 'assistant job was not enqueued' using errcode = '55000'; end if;
  return query select v_workflow.id, v_job.id, v_workflow.status;
end;
$$;

create or replace function public.enqueue_translation_workflow(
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
    or jsonb_typeof(p_input) <> 'object' or octet_length(p_input::text) > 32768
    or jsonb_typeof(p_input -> 'text') is distinct from 'string'
    or coalesce(length(trim(p_input ->> 'text')), 0) not between 1 and 7000
    or p_input ->> 'mode' is null or p_input ->> 'mode' not in ('translate', 'simplify') then
    raise exception 'invalid translation workflow request' using errcode = '22023';
  end if;
  select id into v_workspace_id from public.personal_workspaces where owner_id = p_owner_id for update;
  if v_workspace_id is null then raise exception 'translation workspace unavailable' using errcode = '42501'; end if;
  if not exists (select 1 from public.background_job_type_policies where job_type = 'translation' and enabled) then
    raise exception 'translation job type unavailable' using errcode = '55000';
  end if;
  select * into v_workflow from public.ai_feature_workflows where owner_id = p_owner_id and workspace_id = v_workspace_id
    and feature = 'translate' and idempotency_key = p_idempotency_key for update;
  if found then
    if v_workflow.request_hash <> p_request_hash then raise exception 'translation idempotency conflict' using errcode = '23505'; end if;
    select * into v_job from public.background_jobs where owner_id = p_owner_id and workspace_id = v_workspace_id
      and job_type = 'translation' and input_ref ->> 'workflowId' = v_workflow.id::text order by created_at desc limit 1;
    if v_job.id is null then raise exception 'translation task has no queued job' using errcode = '55000'; end if;
    return query select v_workflow.id, v_job.id, v_workflow.status;
    return;
  end if;
  if (select count(*) from public.background_jobs job where job.owner_id = p_owner_id
      and job.workspace_id = v_workspace_id and job.status in ('queued', 'running')) >= 5 then
    raise exception 'translation job admission limit reached' using errcode = '54000';
  end if;
  insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, status, input)
    values (p_owner_id, v_workspace_id, 'translate', p_idempotency_key, p_request_hash, 'queued', p_input) returning * into v_workflow;
  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_workspace_id, 'translation', jsonb_build_object('workflowId', v_workflow.id),
      'translation:' || v_workflow.id::text, least(policy.max_timeout_seconds, 180), policy.max_retries
      from public.background_job_type_policies policy where policy.job_type = 'translation' and policy.enabled returning * into v_job;
  if v_job.id is null then raise exception 'translation job was not enqueued' using errcode = '55000'; end if;
  return query select v_workflow.id, v_job.id, v_workflow.status;
end;
$$;

create or replace function public.set_assistant_workflow_state(
  p_workflow_id uuid,
  p_job_id uuid,
  p_worker_id uuid,
  p_status text,
  p_result jsonb default null,
  p_error_code text default null,
  p_assistant_request_key uuid default null
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_workflow public.ai_feature_workflows%rowtype;
  v_message jsonb;
  v_existing text;
begin
  if p_status not in ('running', 'completed', 'failed')
    or (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 524288))
    or (p_status = 'completed' and (p_result is null or jsonb_typeof(p_result -> 'assistantMessage') <> 'object' or p_assistant_request_key is null))
    or (p_error_code is not null and p_error_code !~ '^[A-Z0-9_]{1,80}$') then
    raise exception 'invalid assistant workflow state' using errcode = '22023';
  end if;
  select workflow.* into v_workflow from public.ai_feature_workflows workflow
    join public.background_jobs job on job.id = p_job_id
    where workflow.id = p_workflow_id and workflow.feature = 'assistant' and job.job_type = 'assistant'
      and job.status = 'running' and job.lease_owner = p_worker_id and job.lease_expires_at > now()
      and not job.cancellation_requested and job.owner_id = workflow.owner_id and job.workspace_id = workflow.workspace_id
      and job.input_ref ->> 'workflowId' = p_workflow_id::text for update of workflow;
  if not found or v_workflow.status not in ('queued', 'running') then return false; end if;
  if p_status = 'completed' then
    v_message := p_result -> 'assistantMessage';
    if jsonb_typeof(v_message -> 'id') <> 'string' or jsonb_typeof(v_message -> 'role') <> 'string'
      or v_message ->> 'role' <> 'assistant' or jsonb_typeof(v_message -> 'content') <> 'string'
      or coalesce(length(trim(v_message ->> 'content')), 0) not between 1 and 100000
      or jsonb_typeof(coalesce(v_message -> 'citations', '[]'::jsonb)) <> 'array'
      or jsonb_typeof(coalesce(v_message -> 'followUpPrompts', '[]'::jsonb)) <> 'array' then
      raise exception 'invalid assistant message result' using errcode = '22023';
    end if;
    insert into public.ai_assistant_messages (id, owner_id, workspace_id, conversation_id, request_key, role, content, citations, follow_up_prompts)
      values ((v_message ->> 'id')::uuid, v_workflow.owner_id, v_workflow.workspace_id, (v_workflow.input ->> 'conversationId')::uuid,
        p_assistant_request_key, 'assistant', v_message ->> 'content', coalesce(v_message -> 'citations', '[]'::jsonb),
        coalesce(v_message -> 'followUpPrompts', '[]'::jsonb)) on conflict (owner_id, conversation_id, request_key) do nothing;
    select content into v_existing from public.ai_assistant_messages where owner_id = v_workflow.owner_id
      and conversation_id = (v_workflow.input ->> 'conversationId')::uuid and request_key = p_assistant_request_key;
    if v_existing is distinct from v_message ->> 'content' then raise exception 'assistant message idempotency conflict' using errcode = '23505'; end if;
    update public.ai_assistant_conversations set updated_at = now()
      where id = (v_workflow.input ->> 'conversationId')::uuid and owner_id = v_workflow.owner_id;
  end if;
  update public.ai_feature_workflows set status = p_status, result = coalesce(p_result, result), error_code = p_error_code, updated_at = now()
    where id = p_workflow_id and feature = 'assistant' and status in ('queued', 'running');
  return found;
end;
$$;

create or replace function public.set_translation_workflow_state(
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
  if p_status not in ('running', 'completed', 'failed')
    or (p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 32768))
    or (p_status = 'completed' and (p_result is null or jsonb_typeof(p_result -> 'result') <> 'object'))
    or (p_error_code is not null and p_error_code !~ '^[A-Z0-9_]{1,80}$') then
    raise exception 'invalid translation workflow state' using errcode = '22023';
  end if;
  if not exists (select 1 from public.background_jobs job join public.ai_feature_workflows workflow on workflow.id = p_workflow_id
    where job.id = p_job_id and job.job_type = 'translation' and job.status = 'running' and job.lease_owner = p_worker_id
      and job.lease_expires_at > now() and not job.cancellation_requested and job.owner_id = workflow.owner_id
      and job.workspace_id = workflow.workspace_id and workflow.feature = 'translate'
      and job.input_ref ->> 'workflowId' = p_workflow_id::text) then return false; end if;
  update public.ai_feature_workflows set status = p_status, result = coalesce(p_result, result), error_code = p_error_code, updated_at = now()
    where id = p_workflow_id and feature = 'translate' and status in ('queued', 'running');
  return found;
end;
$$;

create or replace function public.request_ai_feature_retry(
  p_owner_id uuid, p_workflow_id uuid, p_idempotency_key uuid, p_feature text, p_job_type text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_workflow public.ai_feature_workflows%rowtype;
  v_job_id uuid;
  v_retry_count integer;
  v_max_retries integer;
begin
  if (p_feature <> 'assistant' or p_job_type <> 'assistant' or p_idempotency_key is null) then
    raise exception 'invalid workflow retry request' using errcode = '22023';
  end if;
  select * into v_workflow from public.ai_feature_workflows where id = p_workflow_id and owner_id = p_owner_id and feature = p_feature for update;
  if not found then return null; end if;
  if exists (select 1 from public.ai_feature_workflow_retries where owner_id = p_owner_id and workflow_id = p_workflow_id and idempotency_key = p_idempotency_key) then
    return p_workflow_id;
  end if;
  if v_workflow.status <> 'failed' then return p_workflow_id; end if;
  select count(*)::integer into v_retry_count from public.ai_feature_workflow_retries where owner_id = p_owner_id and workflow_id = p_workflow_id;
  select max_retries into v_max_retries from public.background_job_type_policies where job_type = p_job_type and enabled;
  if v_max_retries is null or v_retry_count >= 3 then return null; end if;
  if (select count(*) from public.background_jobs where owner_id = p_owner_id and workspace_id = v_workflow.workspace_id and status in ('queued', 'running')) >= 5 then
    raise exception 'AI feature job admission limit reached' using errcode = '54000';
  end if;
  insert into public.ai_feature_workflow_retries (workflow_id, owner_id, idempotency_key) values (p_workflow_id, p_owner_id, p_idempotency_key);
  insert into public.background_jobs (owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds, max_retries)
    select p_owner_id, v_workflow.workspace_id, p_job_type, jsonb_build_object('workflowId', p_workflow_id),
      p_job_type || ':' || p_workflow_id::text || ':retry:' || p_idempotency_key::text,
      least(policy.max_timeout_seconds, 180), policy.max_retries from public.background_job_type_policies policy
      where policy.job_type = p_job_type and policy.enabled returning id into v_job_id;
  if v_job_id is null then raise exception 'AI feature retry was not enqueued' using errcode = '55000'; end if;
  update public.ai_feature_workflows set status = 'queued', result = null, error_code = null, updated_at = now()
    where id = p_workflow_id and owner_id = p_owner_id;
  return p_workflow_id;
end;
$$;

create or replace function public.cancel_ai_feature_workflow(p_owner_id uuid, p_workflow_id uuid, p_feature text, p_job_type text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_workflow public.ai_feature_workflows%rowtype;
begin
  if (p_feature <> 'assistant' or p_job_type <> 'assistant') then
    raise exception 'invalid workflow cancellation request' using errcode = '22023';
  end if;
  select * into v_workflow from public.ai_feature_workflows where id = p_workflow_id and owner_id = p_owner_id and feature = p_feature for update;
  if not found then return null; end if;
  if v_workflow.status in ('submitted', 'queued', 'running') then
    update public.ai_feature_workflows set status = 'cancelled', error_code = null, updated_at = now() where id = p_workflow_id and owner_id = p_owner_id;
    update public.background_jobs set status = case when status = 'queued' then 'cancelled' else status end,
      cancellation_requested = case when status = 'running' then true else cancellation_requested end,
      finished_at = case when status = 'queued' then now() else finished_at end, updated_at = now()
      where owner_id = p_owner_id and job_type = p_job_type and input_ref ->> 'workflowId' = p_workflow_id::text and status in ('queued', 'running');
  end if;
  return p_workflow_id;
end;
$$;

revoke all on function public.create_ai_assistant_conversation(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.enqueue_assistant_workflow(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.enqueue_translation_workflow(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.set_assistant_workflow_state(uuid, uuid, uuid, text, jsonb, text, uuid) from public, anon, authenticated;
revoke all on function public.set_translation_workflow_state(uuid, uuid, uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.request_ai_feature_retry(uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.cancel_ai_feature_workflow(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_ai_assistant_conversation(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.enqueue_assistant_workflow(uuid, uuid, uuid, text, jsonb) to service_role;
grant execute on function public.enqueue_translation_workflow(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.set_assistant_workflow_state(uuid, uuid, uuid, text, jsonb, text, uuid) to service_role;
grant execute on function public.set_translation_workflow_state(uuid, uuid, uuid, text, jsonb, text) to service_role;
grant execute on function public.request_ai_feature_retry(uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.cancel_ai_feature_workflow(uuid, uuid, text, text) to service_role;
