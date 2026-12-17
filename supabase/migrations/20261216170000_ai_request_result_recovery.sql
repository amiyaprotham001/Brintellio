alter table public.ai_usage_reservations
  add column if not exists result jsonb,
  add constraint ai_usage_reservations_result_object
    check (result is null or jsonb_typeof(result) = 'object');

create unique index if not exists ai_usage_events_owner_request_unique
  on public.ai_usage_events (owner_id, request_id);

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
    or nullif(p_result->>'planReservationId', '') is null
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

create or replace function public.get_ai_usage_result(p_owner_id uuid, p_request_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select reservation.result
  from public.ai_usage_reservations reservation
  where reservation.owner_id = p_owner_id and reservation.request_id = p_request_id
$$;

revoke all on function public.save_ai_usage_result(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.get_ai_usage_result(uuid, uuid) from public, anon, authenticated;
grant execute on function public.save_ai_usage_result(uuid, uuid, jsonb) to service_role;
grant execute on function public.get_ai_usage_result(uuid, uuid) to service_role;

create or replace function public.record_ai_usage_event(p_event jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(p_event->>'actorId', '') is null then raise exception 'AI usage owner is required' using errcode = '22023'; end if;
  insert into public.ai_usage_events (
    owner_id, workspace_id, request_id, task, provider_id, model_id, model_version, key_mode,
    input_tokens, cached_input_tokens, output_tokens, estimated_cost_micros_usd, actual_cost_micros_usd,
    cache_status, duration_ms, error_code, usage_source, registry_version, prompt_version
  ) values (
    (p_event->>'actorId')::uuid, nullif(p_event->>'workspaceId', '')::uuid,
    (p_event->>'requestId')::uuid, p_event->>'task', p_event->>'providerId', p_event->>'modelId',
    p_event->>'modelVersion', p_event->>'keyMode', nullif(p_event->>'inputTokens', '')::integer,
    nullif(p_event->>'cachedInputTokens', '')::integer, nullif(p_event->>'outputTokens', '')::integer,
    nullif(p_event->>'estimatedCostMicrosUsd', '')::bigint, nullif(p_event->>'actualCostMicrosUsd', '')::bigint,
    p_event->>'cacheStatus', (p_event->>'durationMs')::integer, nullif(p_event->>'errorCode', ''),
    p_event->>'usageSource', (p_event->>'registryVersion')::integer, p_event->>'promptVersion'
  ) on conflict (owner_id, request_id) do nothing;
end;
$$;

revoke all on function public.record_ai_usage_event(jsonb) from public, anon, authenticated;
grant execute on function public.record_ai_usage_event(jsonb) to service_role;
