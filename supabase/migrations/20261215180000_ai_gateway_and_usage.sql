create table if not exists public.ai_user_entitlements (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null check (plan in ('free', 'paid', 'pro')),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_byok_credentials (
  owner_id uuid not null references auth.users (id) on delete cascade,
  provider_id text not null check (provider_id ~ '^[a-z0-9][a-z0-9._-]{0,119}$'),
  ciphertext text,
  key_version integer not null check (key_version > 0),
  credential_version integer not null check (credential_version > 0),
  status text not null check (status in ('active', 'revoked')),
  updated_at timestamptz not null default now(),
  primary key (owner_id, provider_id),
  check ((status = 'active' and ciphertext is not null) or (status = 'revoked' and ciphertext is null))
);

create table if not exists public.ai_usage_budgets (
  owner_id uuid not null references auth.users (id) on delete cascade,
  scope_type text not null check (scope_type in ('user', 'workspace')),
  scope_id uuid not null,
  period_start date not null,
  limit_micros_usd bigint not null check (limit_micros_usd >= 0),
  reserved_micros_usd bigint not null default 0 check (reserved_micros_usd >= 0),
  spent_micros_usd bigint not null default 0 check (spent_micros_usd >= 0),
  primary key (owner_id, scope_type, scope_id, period_start),
  check ((scope_type = 'user' and scope_id = owner_id) or scope_type = 'workspace')
);

create table if not exists public.ai_usage_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid,
  request_id uuid not null,
  key_mode text not null check (key_mode in ('platform', 'byok')),
  user_reserved_micros_usd bigint not null check (user_reserved_micros_usd >= 0),
  workspace_reserved_micros_usd bigint not null check (workspace_reserved_micros_usd >= 0),
  status text not null check (status in ('reserved', 'ambiguous', 'settled', 'released')),
  settled_micros_usd bigint check (settled_micros_usd is null or settled_micros_usd >= 0),
  settlement_source text not null default 'none' check (settlement_source in ('provider_actual', 'usage_estimate', 'zero_charge', 'none')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (owner_id, request_id)
);

create table if not exists public.ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid,
  request_id uuid not null,
  task text not null,
  provider_id text not null,
  model_id text not null,
  model_version text not null,
  key_mode text not null check (key_mode in ('platform', 'byok')),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  cached_input_tokens integer check (cached_input_tokens is null or cached_input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  estimated_cost_micros_usd bigint check (estimated_cost_micros_usd is null or estimated_cost_micros_usd >= 0),
  actual_cost_micros_usd bigint check (actual_cost_micros_usd is null or actual_cost_micros_usd >= 0),
  cache_status text not null check (cache_status in ('miss', 'hit', 'bypass')),
  duration_ms integer not null check (duration_ms >= 0),
  error_code text,
  usage_source text not null check (usage_source in ('provider_reported', 'estimate', 'unavailable', 'response_cache')),
  registry_version integer not null check (registry_version > 0),
  prompt_version text not null,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_events_owner_created_idx
  on public.ai_usage_events (owner_id, created_at desc);

alter table public.ai_user_entitlements enable row level security;
alter table public.ai_byok_credentials enable row level security;
alter table public.ai_usage_budgets enable row level security;
alter table public.ai_usage_reservations enable row level security;
alter table public.ai_usage_events enable row level security;

revoke all on public.ai_user_entitlements, public.ai_byok_credentials, public.ai_usage_budgets,
  public.ai_usage_reservations, public.ai_usage_events from public, anon, authenticated;
grant all on public.ai_user_entitlements, public.ai_byok_credentials, public.ai_usage_budgets,
  public.ai_usage_reservations, public.ai_usage_events to service_role;
grant select on public.ai_usage_events to authenticated;

create policy "Owners can read their AI usage events"
  on public.ai_usage_events for select to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.get_ai_plan()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select entitlement.plan from public.ai_user_entitlements entitlement
    where entitlement.owner_id = (select auth.uid())), 'free')
$$;

revoke all on function public.get_ai_plan() from public, anon;
grant execute on function public.get_ai_plan() to authenticated;

create or replace function public.reserve_ai_usage(
  p_owner_id uuid,
  p_request_id uuid,
  p_workspace_id uuid,
  p_estimated_cost_micros_usd bigint,
  p_key_mode text
)
returns table (reservation_id uuid, duplicate boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := p_owner_id;
  v_period date := date_trunc('month', now())::date;
  v_estimate bigint := greatest(p_estimated_cost_micros_usd, 0);
  v_user public.ai_usage_budgets%rowtype;
  v_workspace public.ai_usage_budgets%rowtype;
  v_reservation public.ai_usage_reservations%rowtype;
begin
  if v_owner is null or p_request_id is null or p_estimated_cost_micros_usd is null or p_estimated_cost_micros_usd < 0
    or p_key_mode not in ('platform', 'byok') then
    raise exception 'invalid AI reservation' using errcode = '22023';
  end if;

  select reservation.* into v_reservation from public.ai_usage_reservations reservation
    where reservation.owner_id = v_owner and reservation.request_id = p_request_id;
  if found then
    return query select v_reservation.id, true;
    return;
  end if;

  if p_workspace_id is not null and not exists (
    select 1 from public.personal_workspaces workspace
      where workspace.id = p_workspace_id and workspace.owner_id = v_owner
  ) then
    raise exception 'workspace not found' using errcode = '42501';
  end if;

  select budget.* into v_user from public.ai_usage_budgets budget
    where budget.owner_id = v_owner and budget.scope_type = 'user'
      and budget.scope_id = v_owner and budget.period_start = v_period for update;
  if not found then raise exception 'AI usage budget unavailable' using errcode = 'P0001'; end if;

  select reservation.* into v_reservation from public.ai_usage_reservations reservation
    where reservation.owner_id = v_owner and reservation.request_id = p_request_id;
  if found then
    return query select v_reservation.id, true;
    return;
  end if;

  if p_workspace_id is not null then
    select budget.* into v_workspace from public.ai_usage_budgets budget
      where budget.owner_id = v_owner and budget.scope_type = 'workspace'
        and budget.scope_id = p_workspace_id and budget.period_start = v_period for update;
    if not found then raise exception 'AI workspace budget unavailable' using errcode = 'P0001'; end if;
  end if;

  if p_key_mode = 'byok' then v_estimate := 0; end if;
  if v_user.spent_micros_usd + v_user.reserved_micros_usd + v_estimate > v_user.limit_micros_usd
    or (p_workspace_id is not null and v_workspace.spent_micros_usd + v_workspace.reserved_micros_usd + v_estimate > v_workspace.limit_micros_usd) then
    raise exception 'AI usage limit exceeded' using errcode = 'P0001';
  end if;

  update public.ai_usage_budgets budget set reserved_micros_usd = budget.reserved_micros_usd + v_estimate
    where budget.owner_id = v_owner and budget.scope_type = 'user'
      and budget.scope_id = v_owner and budget.period_start = v_period;
  if p_workspace_id is not null then
    update public.ai_usage_budgets budget set reserved_micros_usd = budget.reserved_micros_usd + v_estimate
      where budget.owner_id = v_owner and budget.scope_type = 'workspace'
        and budget.scope_id = p_workspace_id and budget.period_start = v_period;
  end if;

  insert into public.ai_usage_reservations (
    owner_id, workspace_id, request_id, key_mode,
    user_reserved_micros_usd, workspace_reserved_micros_usd, status
  ) values (
    v_owner, p_workspace_id, p_request_id, p_key_mode,
    v_estimate, case when p_workspace_id is null then 0 else v_estimate end, 'reserved'
  ) returning id into reservation_id;
  duplicate := false;
  return next;
end;
$$;

create or replace function public.settle_ai_usage(
  p_owner_id uuid,
  p_reservation_id uuid,
  p_settled_cost_micros_usd bigint,
  p_settlement_source text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := p_owner_id;
  v_reservation public.ai_usage_reservations%rowtype;
  v_user_scope uuid;
  v_period date;
  v_actual bigint;
begin
  select reservation.* into v_reservation from public.ai_usage_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = v_owner for update;
  if not found then raise exception 'AI reservation not found' using errcode = '42501'; end if;
  if v_reservation.status in ('settled', 'released') then return; end if;
  if p_status not in ('settled', 'released', 'ambiguous')
    or p_settlement_source not in ('provider_actual', 'usage_estimate', 'zero_charge', 'none')
    or (p_status = 'settled' and (p_settled_cost_micros_usd is null or p_settled_cost_micros_usd < 0 or p_settlement_source = 'none'))
    or (p_status <> 'settled' and p_settlement_source <> 'none') then
    raise exception 'invalid AI settlement' using errcode = '22023';
  end if;
  if p_status = 'ambiguous' then
    update public.ai_usage_reservations set status = 'ambiguous', settlement_source = 'none' where id = v_reservation.id;
    return;
  end if;

  if p_status = 'settled' and v_reservation.key_mode = 'byok'
    and (p_settled_cost_micros_usd <> 0 or p_settlement_source <> 'zero_charge') then
    raise exception 'BYOK cannot settle platform spend' using errcode = '22023';
  end if;
  if p_status = 'settled' and v_reservation.key_mode = 'platform' and p_settlement_source = 'zero_charge' then
    raise exception 'invalid platform settlement source' using errcode = '22023';
  end if;
  v_actual := case when p_status = 'released' then 0 else p_settled_cost_micros_usd end;
  v_period := date_trunc('month', v_reservation.created_at)::date;
  update public.ai_usage_budgets budget set
    reserved_micros_usd = greatest(0, budget.reserved_micros_usd - v_reservation.user_reserved_micros_usd),
    spent_micros_usd = budget.spent_micros_usd + v_actual
  where budget.owner_id = v_owner and budget.scope_type = 'user' and budget.scope_id = v_owner
    and budget.period_start = v_period;
  if v_reservation.workspace_id is not null then
    update public.ai_usage_budgets budget set
      reserved_micros_usd = greatest(0, budget.reserved_micros_usd - v_reservation.workspace_reserved_micros_usd),
      spent_micros_usd = budget.spent_micros_usd + v_actual
    where budget.owner_id = v_owner and budget.scope_type = 'workspace'
      and budget.scope_id = v_reservation.workspace_id and budget.period_start = v_period;
  end if;
  update public.ai_usage_reservations set status = p_status, settled_micros_usd = v_actual, settlement_source = p_settlement_source, settled_at = now()
    where id = v_reservation.id;
end;
$$;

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
  );
end;
$$;

revoke all on function public.reserve_ai_usage(uuid, uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.settle_ai_usage(uuid, uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.record_ai_usage_event(jsonb) from public, anon;
revoke all on function public.record_ai_usage_event(jsonb) from authenticated;
grant execute on function public.reserve_ai_usage(uuid, uuid, uuid, bigint, text) to service_role;
grant execute on function public.settle_ai_usage(uuid, uuid, bigint, text, text) to service_role;
grant execute on function public.record_ai_usage_event(jsonb) to service_role;
