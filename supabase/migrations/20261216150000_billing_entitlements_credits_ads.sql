create table if not exists public.billing_plan_catalog (
  plan_id text primary key check (plan_id ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  version integer not null check (version > 0),
  enabled boolean not null default false,
  is_paid boolean not null,
  is_free boolean not null,
  ads_eligible boolean not null default false,
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  created_at timestamptz not null default now(),
  check (effective_until is null or effective_until > effective_from),
  check (is_paid <> is_free),
  check (not ads_eligible or is_free)
);

create table if not exists public.billing_plan_features (
  plan_id text not null references public.billing_plan_catalog (plan_id) on delete cascade,
  feature_key text not null check (feature_key ~ '^[a-z0-9][a-z0-9:._-]{0,119}$'),
  enabled boolean not null,
  primary key (plan_id, feature_key)
);

create table if not exists public.billing_plan_models (
  plan_id text not null references public.billing_plan_catalog (plan_id) on delete cascade,
  model_id text not null check (model_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,199}$'),
  enabled boolean not null,
  primary key (plan_id, model_id)
);

create table if not exists public.billing_plan_limits (
  plan_id text not null references public.billing_plan_catalog (plan_id) on delete cascade,
  limit_key text not null check (limit_key ~ '^[a-z0-9][a-z0-9:._-]{0,119}$'),
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  unit text not null check (char_length(unit) between 1 and 60),
  window_kind text not null check (char_length(window_kind) between 1 and 40),
  limit_value bigint not null check (limit_value >= 0),
  primary key (plan_id, limit_key, scope_kind)
);

create table if not exists public.billing_product_mappings (
  environment text not null check (environment in ('sandbox', 'production')),
  polar_product_id uuid not null,
  plan_id text not null references public.billing_plan_catalog (plan_id),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (environment, polar_product_id),
  unique (environment, plan_id, polar_product_id)
);

create table if not exists public.billing_platform_settings (
  singleton_id smallint primary key check (singleton_id = 1),
  free_plan_id text references public.billing_plan_catalog (plan_id),
  polar_enabled boolean not null default false,
  subscription_proration_behavior text check (subscription_proration_behavior is null or subscription_proration_behavior in ('invoice', 'prorate', 'next_period')),
  monetag_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.billing_platform_settings (singleton_id) values (1) on conflict (singleton_id) do nothing;

create table if not exists public.billing_account_state (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text references public.billing_plan_catalog (plan_id),
  status text not null check (status in (
    'free', 'trialing', 'active', 'past_due', 'canceled', 'paused', 'unpaid', 'incomplete', 'unknown'
  )),
  polar_product_id uuid,
  polar_subscription_id uuid,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  provider_state_at timestamptz,
  synced_at timestamptz not null default now(),
  check ((status in ('active', 'trialing') and polar_subscription_id is not null and plan_id is not null)
    or status not in ('active', 'trialing'))
);

create table if not exists public.polar_webhook_events (
  event_id text primary key check (char_length(event_id) between 1 and 200),
  event_type text not null check (char_length(event_type) between 1 and 120),
  api_version text not null check (char_length(api_version) between 1 and 40),
  external_customer_id uuid,
  provider_event_at timestamptz not null,
  processed boolean not null default false,
  outcome text not null default 'received' check (outcome in ('received', 'applied', 'duplicate', 'unmapped', 'ignored')),
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists public.polar_refund_records (
  refund_id uuid primary key,
  order_id uuid not null,
  owner_id uuid references auth.users (id) on delete set null,
  status text not null check (status in ('pending', 'succeeded', 'failed', 'canceled', 'unknown')),
  amount bigint not null check (amount >= 0),
  tax_amount bigint not null check (tax_amount >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  provider_modified_at timestamptz not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.polar_orders (
  order_id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('created', 'paid', 'refunded', 'partially_refunded', 'unknown')),
  amount bigint not null check (amount >= 0),
  tax_amount bigint not null check (tax_amount >= 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  provider_modified_at timestamptz not null,
  synced_at timestamptz not null default now()
);

create table if not exists public.polar_refund_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.polar_orders (order_id) on delete restrict,
  owner_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount > 0),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  reason text not null check (reason in ('duplicate', 'fraudulent', 'customer_request', 'service_disruption', 'satisfaction_guarantee', 'other')),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  status text not null check (status in ('prepared', 'succeeded', 'failed', 'unknown')),
  polar_refund_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, idempotency_key)
);

create table if not exists public.credit_accounts (
  owner_id uuid not null references auth.users (id) on delete cascade,
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  scope_id uuid not null,
  unit text not null check (unit ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  available_units bigint not null default 0 check (available_units >= 0),
  reserved_units bigint not null default 0 check (reserved_units >= 0),
  spent_units bigint not null default 0 check (spent_units >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, scope_kind, scope_id, unit),
  check ((scope_kind = 'user' and scope_id = owner_id) or scope_kind = 'workspace')
);

create table if not exists public.credit_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  scope_id uuid not null,
  unit text not null check (unit ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  reserved_units bigint not null check (reserved_units > 0),
  settled_units bigint check (settled_units is null or settled_units >= 0),
  status text not null check (status in ('reserved', 'settled', 'released')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (owner_id, scope_kind, scope_id, unit, idempotency_key),
  check ((scope_kind = 'user' and scope_id = owner_id) or scope_kind = 'workspace')
);

create table if not exists public.credit_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  scope_id uuid not null,
  unit text not null check (unit ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  entry_type text not null check (entry_type in ('grant', 'reservation', 'settlement', 'release', 'reversal')),
  units_delta bigint not null,
  spent_units_delta bigint not null default 0,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 220),
  reservation_id uuid,
  reversal_of uuid references public.credit_ledger_entries (id),
  source_ref text,
  created_at timestamptz not null default now(),
  unique (owner_id, scope_kind, scope_id, unit, idempotency_key),
  check ((scope_kind = 'user' and scope_id = owner_id) or scope_kind = 'workspace'),
  check ((entry_type = 'reservation' and units_delta < 0 and reservation_id is not null and spent_units_delta = 0)
    or (entry_type = 'settlement' and units_delta = 0 and spent_units_delta >= 0 and reservation_id is null)
    or (entry_type = 'reversal' and reversal_of is not null and reservation_id is null)
    or (entry_type in ('grant', 'release') and units_delta <> 0 and spent_units_delta = 0 and reservation_id is null))
);
create index if not exists credit_ledger_account_idx
  on public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, created_at, id);

create or replace function public.reject_credit_ledger_mutation()
returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'credit ledger entries are append-only' using errcode = '55000';
end;
$$;
create trigger credit_ledger_append_only
  before update or delete on public.credit_ledger_entries
  for each row execute function public.reject_credit_ledger_mutation();

create table if not exists public.billing_usage_counters (
  owner_id uuid not null references auth.users (id) on delete cascade,
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  scope_id uuid not null,
  limit_key text not null,
  window_start timestamptz not null,
  consumed_units bigint not null default 0 check (consumed_units >= 0),
  reserved_units bigint not null default 0 check (reserved_units >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, scope_kind, scope_id, limit_key, window_start),
  check ((scope_kind = 'user' and scope_id = owner_id) or scope_kind = 'workspace')
);

create table if not exists public.billing_usage_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  scope_kind text not null check (scope_kind in ('user', 'workspace')),
  scope_id uuid not null,
  limit_key text not null,
  window_start timestamptz not null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  reserved_units bigint not null check (reserved_units > 0),
  actual_units bigint check (actual_units is null or actual_units >= 0),
  status text not null check (status in ('reserved', 'settled', 'released')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (owner_id, scope_kind, scope_id, limit_key, window_start, idempotency_key),
  check ((scope_kind = 'user' and scope_id = owner_id) or scope_kind = 'workspace')
);

create table if not exists public.monetag_placements (
  placement_key text primary key check (placement_key ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  route_path text not null check (route_path like '/%' and route_path not like '%*%'),
  ad_format text not null check (char_length(ad_format) between 1 and 80),
  zone_id text not null check (char_length(zone_id) between 1 and 120),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  unique (route_path)
);

create table if not exists public.monetag_consent_states (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  granted boolean not null default false,
  policy_version text not null check (char_length(policy_version) between 1 and 80),
  updated_at timestamptz not null default now()
);

alter table public.billing_plan_catalog enable row level security;
alter table public.billing_plan_features enable row level security;
alter table public.billing_plan_models enable row level security;
alter table public.billing_plan_limits enable row level security;
alter table public.billing_product_mappings enable row level security;
alter table public.billing_platform_settings enable row level security;
alter table public.billing_account_state enable row level security;
alter table public.polar_webhook_events enable row level security;
alter table public.polar_refund_records enable row level security;
alter table public.polar_orders enable row level security;
alter table public.polar_refund_requests enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_reservations enable row level security;
alter table public.credit_ledger_entries enable row level security;
alter table public.billing_usage_counters enable row level security;
alter table public.billing_usage_reservations enable row level security;
alter table public.monetag_placements enable row level security;
alter table public.monetag_consent_states enable row level security;

revoke all on public.billing_plan_catalog, public.billing_plan_features, public.billing_plan_models,
  public.billing_plan_limits, public.billing_product_mappings, public.billing_platform_settings,
  public.billing_account_state, public.polar_webhook_events, public.polar_refund_records, public.polar_orders, public.polar_refund_requests,
  public.credit_accounts, public.credit_reservations, public.credit_ledger_entries,
  public.billing_usage_counters, public.billing_usage_reservations,
  public.monetag_placements, public.monetag_consent_states from public, anon, authenticated;
grant all on public.billing_plan_catalog, public.billing_plan_features, public.billing_plan_models,
  public.billing_plan_limits, public.billing_product_mappings, public.billing_platform_settings,
  public.billing_account_state, public.polar_webhook_events, public.polar_refund_records, public.polar_orders, public.polar_refund_requests,
  public.credit_accounts, public.credit_reservations, public.credit_ledger_entries,
  public.billing_usage_counters, public.billing_usage_reservations,
  public.monetag_placements, public.monetag_consent_states to service_role;
revoke all on public.credit_accounts, public.credit_reservations, public.credit_ledger_entries,
  public.billing_usage_counters, public.billing_usage_reservations from service_role;
grant select on public.credit_accounts, public.credit_reservations, public.credit_ledger_entries,
  public.billing_usage_counters, public.billing_usage_reservations to service_role;

create or replace function public.billing_entitlement(p_owner_id uuid, p_feature_key text)
returns table (allowed boolean, plan_id text, plan_version integer, is_paid boolean)
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.billing_account_state (owner_id, plan_id, status)
  select p_owner_id, plan.plan_id, case when plan.plan_id is null then 'unknown' else 'free' end
  from public.billing_platform_settings settings
  left join public.billing_plan_catalog plan on plan.plan_id = settings.free_plan_id and plan.is_free and plan.enabled
    and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
  where settings.singleton_id = 1
  on conflict (owner_id) do nothing;

  return query
  select coalesce(feature.enabled, false), plan.plan_id, plan.version, plan.is_paid
  from public.billing_account_state account
  join public.billing_plan_catalog plan on plan.plan_id = account.plan_id
  left join public.billing_plan_features feature on feature.plan_id = plan.plan_id and feature.feature_key = p_feature_key
  where account.owner_id = p_owner_id and plan.enabled
    and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
    and account.status in ('free', 'active', 'trialing')
    and (account.status = 'free' or account.current_period_end is null or account.current_period_end > now())
  union all
  select false, null::text, null::integer, null::boolean
  where not exists (
    select 1 from public.billing_account_state account
    join public.billing_plan_catalog plan on plan.plan_id = account.plan_id
    where account.owner_id = p_owner_id and plan.enabled
      and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
      and account.status in ('free', 'active', 'trialing')
      and (account.status = 'free' or account.current_period_end is null or account.current_period_end > now())
  )
  limit 1;
  if not found then return query select false, null::text, null::integer, null::boolean; end if;
end;
$$;

create or replace function public.ensure_billing_account(p_owner_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_plan_id text;
begin
  insert into public.billing_account_state (owner_id, plan_id, status)
  select p_owner_id, plan.plan_id, case when plan.plan_id is null then 'unknown' else 'free' end
  from public.billing_platform_settings settings
  left join public.billing_plan_catalog plan on plan.plan_id = settings.free_plan_id and plan.is_free and plan.enabled
    and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
  where settings.singleton_id = 1
  on conflict (owner_id) do nothing;
  select account.plan_id into v_plan_id from public.billing_account_state account where account.owner_id = p_owner_id;
  return v_plan_id;
end;
$$;

create or replace function public.apply_polar_billing_event(
  p_event_id text,
  p_event_type text,
  p_api_version text,
  p_environment text,
  p_external_customer_id uuid,
  p_provider_event_at timestamptz,
  p_customer_state jsonb default null,
  p_order jsonb default null,
  p_refund jsonb default null
)
returns table (duplicate boolean, outcome text)
language plpgsql security definer set search_path = '' as $$
declare
  v_inserted integer;
  v_candidate_count integer;
  v_plan_count integer;
  v_plan_id text;
  v_product_id uuid;
  v_subscription_id uuid;
  v_status text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_cancel_at_period_end boolean;
  v_free_plan text;
  v_available bigint;
begin
  if p_event_id is null or char_length(p_event_id) not between 1 and 200
    or p_event_type is null or char_length(p_event_type) not between 1 and 120
    or p_api_version is null or char_length(p_api_version) not between 1 and 40
    or p_environment is null or p_environment not in ('sandbox', 'production')
    or p_provider_event_at is null then
    raise exception 'invalid Polar event' using errcode = '22023';
  end if;

  insert into public.polar_webhook_events (event_id, event_type, api_version, external_customer_id, provider_event_at)
  values (p_event_id, p_event_type, p_api_version, p_external_customer_id, p_provider_event_at)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return query select true, 'duplicate'::text;
    return;
  end if;

  if p_refund is not null then
    insert into public.polar_refund_records (
      refund_id, order_id, owner_id, status, amount, tax_amount, currency, provider_modified_at
    ) values (
      (p_refund->>'id')::uuid, (p_refund->>'order_id')::uuid, p_external_customer_id,
      case when p_refund->>'status' in ('pending', 'succeeded', 'failed', 'canceled') then p_refund->>'status' else 'unknown' end,
      greatest(coalesce((p_refund->>'amount')::bigint, 0), 0),
      greatest(coalesce((p_refund->>'tax_amount')::bigint, 0), 0),
      lower(coalesce(p_refund->>'currency', 'usd')),
      coalesce(nullif(p_refund->>'modified_at', '')::timestamptz, p_provider_event_at)
    ) on conflict (refund_id) do update set
      status = excluded.status, amount = excluded.amount, tax_amount = excluded.tax_amount,
      currency = excluded.currency, provider_modified_at = excluded.provider_modified_at, synced_at = now()
    where excluded.provider_modified_at >= public.polar_refund_records.provider_modified_at;
    update public.polar_refund_requests set
      status = case when polar_refund_requests.status = 'succeeded' then 'succeeded'
        when p_refund->>'status' = 'succeeded' then 'succeeded'
        when p_refund->>'status' = 'failed' then 'failed' else polar_refund_requests.status end,
      updated_at = now()
    where polar_refund_id = (p_refund->>'id')::uuid
      and status in ('prepared', 'unknown', 'succeeded', 'failed');
  end if;

  if p_order is not null and p_external_customer_id is not null then
    insert into public.polar_orders (order_id, owner_id, status, amount, tax_amount, currency, provider_modified_at)
    values (
      (p_order->>'id')::uuid,
      p_external_customer_id,
      case when p_order->>'status' in ('created', 'paid', 'refunded', 'partially_refunded') then p_order->>'status' else 'unknown' end,
      greatest(coalesce((p_order->>'total_amount')::bigint, (p_order->>'amount')::bigint, 0), 0),
      greatest(coalesce((p_order->>'tax_amount')::bigint, 0), 0),
      lower(coalesce(p_order->>'currency', 'usd')),
      coalesce(nullif(p_order->>'modified_at', '')::timestamptz, p_provider_event_at)
    ) on conflict (order_id) do update set
      status = excluded.status, amount = excluded.amount, tax_amount = excluded.tax_amount,
      currency = excluded.currency, provider_modified_at = excluded.provider_modified_at, synced_at = now()
    where excluded.provider_modified_at >= public.polar_orders.provider_modified_at;
  end if;

  if p_external_customer_id is null then
    update public.polar_webhook_events set processed = true, outcome = 'unmapped', processed_at = now()
      where event_id = p_event_id;
    return query select false, 'unmapped'::text;
    return;
  end if;

  if p_customer_state is not null then
    if nullif(p_customer_state->>'external_id', '') is null
      or (p_customer_state->>'external_id')::uuid <> p_external_customer_id then
      raise exception 'Polar customer association mismatch' using errcode = '42501';
    end if;

    select count(*), count(distinct mapping.plan_id) into v_candidate_count, v_plan_count
    from jsonb_array_elements(coalesce(p_customer_state->'active_subscriptions', '[]'::jsonb)) active_subscription
    join public.billing_product_mappings mapping on mapping.environment = p_environment
      and mapping.polar_product_id = (active_subscription->>'product_id')::uuid and mapping.enabled
    join public.billing_plan_catalog plan on plan.plan_id = mapping.plan_id and plan.enabled
    where active_subscription->>'status' in ('active', 'trialing');

    if v_plan_count > 1 then
      raise exception 'Polar customer has conflicting active plan mappings' using errcode = '23514';
    end if;

    if v_candidate_count > 0 then
      select mapping.plan_id, mapping.polar_product_id,
        (active_subscription->>'id')::uuid,
        active_subscription->>'status',
        nullif(active_subscription->>'current_period_start', '')::timestamptz,
        nullif(active_subscription->>'current_period_end', '')::timestamptz,
        coalesce((active_subscription->>'cancel_at_period_end')::boolean, false)
      into v_plan_id, v_product_id, v_subscription_id, v_status,
        v_period_start, v_period_end, v_cancel_at_period_end
      from jsonb_array_elements(coalesce(p_customer_state->'active_subscriptions', '[]'::jsonb)) active_subscription
      join public.billing_product_mappings mapping on mapping.environment = p_environment
        and mapping.polar_product_id = (active_subscription->>'product_id')::uuid and mapping.enabled
      join public.billing_plan_catalog plan on plan.plan_id = mapping.plan_id and plan.enabled
      where active_subscription->>'status' in ('active', 'trialing')
      order by nullif(active_subscription->>'current_period_end', '')::timestamptz desc nulls last
      limit 1;
    else
      select plan.plan_id into v_free_plan from public.billing_platform_settings settings
        left join public.billing_plan_catalog plan on plan.plan_id = settings.free_plan_id and plan.is_free and plan.enabled
          and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
        where settings.singleton_id = 1;
      v_plan_id := v_free_plan;
      v_status := case when v_free_plan is null then 'unknown' else 'free' end;
      v_product_id := null;
      v_subscription_id := null;
      v_period_start := null;
      v_period_end := null;
      v_cancel_at_period_end := false;
    end if;

    insert into public.billing_account_state (
      owner_id, plan_id, status, polar_product_id, polar_subscription_id,
      current_period_start, current_period_end, cancel_at_period_end, provider_state_at, synced_at
    ) values (
      p_external_customer_id, v_plan_id, v_status, v_product_id, v_subscription_id,
      v_period_start, v_period_end, v_cancel_at_period_end, p_provider_event_at, now()
    ) on conflict (owner_id) do update set
      plan_id = excluded.plan_id, status = excluded.status, polar_product_id = excluded.polar_product_id,
      polar_subscription_id = excluded.polar_subscription_id, current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
      provider_state_at = excluded.provider_state_at, synced_at = now()
    where public.billing_account_state.provider_state_at is null
      or excluded.provider_state_at >= public.billing_account_state.provider_state_at;
  elsif p_event_type = 'subscription.past_due' then
    update public.billing_account_state set status = 'past_due', plan_id = null,
      polar_subscription_id = null, synced_at = now(), provider_state_at = p_provider_event_at
    where owner_id = p_external_customer_id
      and (provider_state_at is null or provider_state_at <= p_provider_event_at);
  elsif p_event_type = 'subscription.paused' then
    update public.billing_account_state set status = 'paused', plan_id = null,
      polar_subscription_id = null, synced_at = now(), provider_state_at = p_provider_event_at
    where owner_id = p_external_customer_id
      and (provider_state_at is null or provider_state_at <= p_provider_event_at);
  elsif p_event_type = 'subscription.revoked' then
    select plan.plan_id into v_free_plan from public.billing_platform_settings settings
      left join public.billing_plan_catalog plan on plan.plan_id = settings.free_plan_id and plan.is_free and plan.enabled
        and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
      where settings.singleton_id = 1;
    update public.billing_account_state set status = case when v_free_plan is null then 'unknown' else 'free' end,
      plan_id = v_free_plan, polar_product_id = null, polar_subscription_id = null,
      current_period_start = null, current_period_end = null, cancel_at_period_end = false,
      synced_at = now(), provider_state_at = p_provider_event_at
    where owner_id = p_external_customer_id
      and (provider_state_at is null or provider_state_at <= p_provider_event_at);
  end if;

  update public.polar_webhook_events set processed = true,
    outcome = case when p_customer_state is not null or p_event_type in ('subscription.past_due', 'subscription.paused', 'subscription.revoked') then 'applied' else 'ignored' end,
    processed_at = now()
  where event_id = p_event_id;
  return query select false, case when p_customer_state is not null then 'applied' else 'ignored' end::text;
end;
$$;

create or replace function public.begin_polar_refund(
  p_order_id uuid, p_amount bigint, p_reason text, p_idempotency_key text
)
returns table (request_id uuid, duplicate boolean, status text, currency text)
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.polar_orders%rowtype;
  v_existing public.polar_refund_requests%rowtype;
  v_committed bigint;
begin
  if p_order_id is null or p_amount is null or p_amount <= 0
    or p_reason not in ('duplicate', 'fraudulent', 'customer_request', 'service_disruption', 'satisfaction_guarantee', 'other')
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200 then
    raise exception 'invalid refund request' using errcode = '22023';
  end if;
  select order_row.* into v_order from public.polar_orders order_row where order_row.order_id = p_order_id for update;
  if not found then raise exception 'billing order not found' using errcode = 'P0001'; end if;
  select refund_request.* into v_existing from public.polar_refund_requests refund_request
    where refund_request.order_id = p_order_id and refund_request.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.amount <> p_amount or v_existing.reason <> p_reason then raise exception 'refund idempotency key conflict' using errcode = '23505'; end if;
    request_id := v_existing.id; duplicate := true; status := v_existing.status; currency := v_existing.currency; return next; return;
  end if;
  if v_order.status not in ('paid', 'partially_refunded') then raise exception 'order is not refundable' using errcode = 'P0001'; end if;
  select coalesce(sum(refund_request.amount), 0) into v_committed from public.polar_refund_requests refund_request
    where refund_request.order_id = p_order_id and refund_request.status in ('prepared', 'unknown', 'succeeded');
  select v_committed + coalesce(sum(refund.amount), 0) into v_committed from public.polar_refund_records refund
    where refund.order_id = p_order_id and refund.status in ('pending', 'succeeded')
      and not exists (select 1 from public.polar_refund_requests request where request.polar_refund_id = refund.refund_id);
  if p_amount > greatest(0, v_order.amount - v_order.tax_amount - v_committed) then
    raise exception 'refund exceeds remaining refundable amount' using errcode = 'P0001';
  end if;
  insert into public.polar_refund_requests (order_id, owner_id, amount, currency, reason, idempotency_key, status)
    values (p_order_id, v_order.owner_id, p_amount, v_order.currency, p_reason, p_idempotency_key, 'prepared')
    returning id, polar_refund_requests.status, polar_refund_requests.currency into request_id, status, currency;
  duplicate := false;
  return next;
end;
$$;

create or replace function public.finish_polar_refund(
  p_request_id uuid, p_refund_id uuid, p_status text
)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if p_status not in ('succeeded', 'failed', 'unknown') then raise exception 'invalid refund result' using errcode = '22023'; end if;
  update public.polar_refund_requests set
    status = case when polar_refund_requests.status = 'succeeded' then 'succeeded' else p_status end,
    polar_refund_id = coalesce(p_refund_id, polar_refund_id), updated_at = now()
  where id = p_request_id
  returning polar_refund_requests.status into v_status;
  if not found then raise exception 'refund request not found' using errcode = 'P0001'; end if;
  return v_status;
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
  v_entry_id uuid;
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
  select entry.id into v_entry_id from public.credit_ledger_entries entry
    where entry.owner_id = p_owner_id and entry.scope_kind = p_scope_kind and entry.scope_id = p_scope_id
      and entry.unit = p_unit and entry.idempotency_key = p_idempotency_key;
  if v_entry_id is not null then return query select true, v_account.available_units; return; end if;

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
  if found then return query select v_reservation.id, true, v_account.available_units; return; end if;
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
  v_release bigint;
  v_available bigint;
  v_spent bigint;
begin
  select reservation.* into v_reservation from public.credit_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = p_owner_id for update;
  if not found then raise exception 'credit reservation not found' using errcode = '42501'; end if;
  select account.* into v_account from public.credit_accounts account
    where account.owner_id = v_reservation.owner_id and account.scope_kind = v_reservation.scope_kind
      and account.scope_id = v_reservation.scope_id and account.unit = v_reservation.unit for update;
  if v_reservation.status = 'settled' then return query select true, v_account.available_units, v_account.spent_units; return; end if;
  if v_reservation.status <> 'reserved' then raise exception 'credit reservation is terminal' using errcode = '55000'; end if;
  if p_actual_units is null or p_actual_units < 0 or p_actual_units > v_reservation.reserved_units
    or p_settlement_key is null or char_length(p_settlement_key) not between 1 and 220 then
    raise exception 'invalid credit settlement' using errcode = '22023';
  end if;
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

create or replace function public.release_usage_credits(p_owner_id uuid, p_reservation_id uuid, p_release_key text)
returns table (duplicate boolean, available_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_reservation public.credit_reservations%rowtype;
  v_account public.credit_accounts%rowtype;
  v_available bigint;
begin
  select reservation.* into v_reservation from public.credit_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = p_owner_id for update;
  if not found then raise exception 'credit reservation not found' using errcode = '42501'; end if;
  select account.* into v_account from public.credit_accounts account
    where account.owner_id = v_reservation.owner_id and account.scope_kind = v_reservation.scope_kind
      and account.scope_id = v_reservation.scope_id and account.unit = v_reservation.unit for update;
  if v_reservation.status = 'released' then return query select true, v_account.available_units; return; end if;
  if v_reservation.status <> 'reserved' then raise exception 'credit reservation is terminal' using errcode = '55000'; end if;
  insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, idempotency_key, source_ref)
    values (v_reservation.owner_id, v_reservation.scope_kind, v_reservation.scope_id, v_reservation.unit,
      'release', v_reservation.reserved_units, 'release:' || p_release_key, p_reservation_id::text);
  update public.credit_accounts as account set available_units = account.available_units + v_reservation.reserved_units,
    reserved_units = account.reserved_units - v_reservation.reserved_units, updated_at = now()
    where owner_id = v_reservation.owner_id and scope_kind = v_reservation.scope_kind
      and scope_id = v_reservation.scope_id and unit = v_reservation.unit
    returning account.available_units into v_available;
  update public.credit_reservations set status = 'released', settled_units = 0, settled_at = now() where id = v_reservation.id;
  return query select false, v_available;
end;
$$;

create or replace function public.reverse_usage_credits(
  p_owner_id uuid, p_entry_id uuid, p_units bigint, p_idempotency_key text, p_source_ref text default null
)
returns table (duplicate boolean, available_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.credit_ledger_entries%rowtype;
  v_account public.credit_accounts%rowtype;
  v_reversed bigint;
  v_delta bigint;
  v_available bigint;
begin
  select entry.* into v_entry from public.credit_ledger_entries entry where entry.id = p_entry_id and entry.owner_id = p_owner_id;
  if not found or v_entry.entry_type not in ('grant', 'settlement') then raise exception 'credit entry cannot be reversed' using errcode = '42501'; end if;
  select account.* into v_account from public.credit_accounts account where account.owner_id = v_entry.owner_id
    and account.scope_kind = v_entry.scope_kind and account.scope_id = v_entry.scope_id and account.unit = v_entry.unit for update;
  if exists (select 1 from public.credit_ledger_entries entry where entry.owner_id = p_owner_id
    and entry.scope_kind = v_entry.scope_kind and entry.scope_id = v_entry.scope_id and entry.unit = v_entry.unit
    and entry.idempotency_key = p_idempotency_key) then
    return query select true, v_account.available_units; return;
  end if;
  select coalesce(sum(case when v_entry.entry_type = 'settlement' then abs(entry.spent_units_delta) else abs(entry.units_delta) end), 0)
    into v_reversed from public.credit_ledger_entries entry where entry.reversal_of = p_entry_id;
  if p_units is null or p_units <= 0 or v_reversed + p_units > (case when v_entry.entry_type = 'settlement' then v_entry.spent_units_delta else abs(v_entry.units_delta) end)
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 220 then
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

create or replace function public.reconcile_usage_credit_account(p_owner_id uuid, p_scope_kind text, p_scope_id uuid, p_unit text)
returns table (available_units bigint, reserved_units bigint, spent_units bigint, repaired boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.credit_accounts%rowtype;
  v_available bigint;
  v_reserved bigint;
  v_spent bigint;
begin
  select account.* into v_account from public.credit_accounts account where account.owner_id = p_owner_id
    and account.scope_kind = p_scope_kind and account.scope_id = p_scope_id and account.unit = p_unit for update;
  if not found then raise exception 'credit account not found' using errcode = 'P0001'; end if;
  select coalesce(sum(entry.units_delta), 0), coalesce(sum(entry.spent_units_delta), 0)
    into v_available, v_spent from public.credit_ledger_entries entry where entry.owner_id = p_owner_id
      and entry.scope_kind = p_scope_kind and entry.scope_id = p_scope_id and entry.unit = p_unit;
  select coalesce(sum(reservation.reserved_units), 0) into v_reserved from public.credit_reservations reservation
    where reservation.owner_id = p_owner_id and reservation.scope_kind = p_scope_kind
      and reservation.scope_id = p_scope_id and reservation.unit = p_unit and reservation.status = 'reserved';
  if v_available < 0 or v_reserved < 0 or v_spent < 0 then raise exception 'credit ledger invariant violated' using errcode = '23514'; end if;
  repaired := v_account.available_units <> v_available or v_account.reserved_units <> v_reserved or v_account.spent_units <> v_spent;
  update public.credit_accounts set available_units = v_available, reserved_units = v_reserved, spent_units = v_spent, updated_at = now()
    where owner_id = p_owner_id and scope_kind = p_scope_kind and scope_id = p_scope_id and unit = p_unit;
  return query select v_available, v_reserved, v_spent, repaired;
end;
$$;

create or replace function public.reserve_billing_usage(
  p_owner_id uuid, p_scope_kind text, p_scope_id uuid, p_limit_key text,
  p_units bigint, p_idempotency_key text
)
returns table (reservation_id uuid, duplicate boolean, remaining_units bigint, unit text, window_start timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_plan_id text;
  v_limit public.billing_plan_limits%rowtype;
  v_window_start timestamptz;
  v_counter public.billing_usage_counters%rowtype;
  v_reservation public.billing_usage_reservations%rowtype;
begin
  if p_owner_id is null or p_scope_kind is null or p_scope_kind not in ('user', 'workspace') or p_scope_id is null
    or p_limit_key is null or p_units is null or p_units <= 0
    or p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 200 then
    raise exception 'invalid usage reservation' using errcode = '22023';
  end if;
  if (p_scope_kind = 'user' and p_scope_id <> p_owner_id)
    or (p_scope_kind = 'workspace' and not exists (
      select 1 from public.personal_workspaces workspace where workspace.id = p_scope_id and workspace.owner_id = p_owner_id
    )) then raise exception 'usage scope denied' using errcode = '42501'; end if;

  perform public.ensure_billing_account(p_owner_id);
  select account.plan_id into v_plan_id from public.billing_account_state account
  join public.billing_plan_catalog plan on plan.plan_id = account.plan_id and plan.enabled
    and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
  where account.owner_id = p_owner_id and account.status in ('free', 'active', 'trialing')
    and (account.status = 'free' or account.current_period_end is null or account.current_period_end > now())
  for share of account;
  if v_plan_id is null then raise exception 'billing plan is unavailable' using errcode = 'P0001'; end if;

  select rule.* into v_limit from public.billing_plan_limits rule
  where rule.plan_id = v_plan_id and rule.limit_key = p_limit_key and rule.scope_kind = p_scope_kind;
  if not found then raise exception 'usage limit is not configured' using errcode = 'P0001'; end if;
  if v_limit.window_kind = 'daily' then v_window_start := date_trunc('day', now());
  elsif v_limit.window_kind = 'monthly' then v_window_start := date_trunc('month', now());
  elsif v_limit.window_kind = 'billing_period' then
    select account.current_period_start into v_window_start from public.billing_account_state account where account.owner_id = p_owner_id;
    if v_window_start is null then raise exception 'billing period is unavailable' using errcode = 'P0001'; end if;
  elsif v_limit.window_kind = 'lifetime' then v_window_start := 'epoch'::timestamptz;
  else raise exception 'unsupported usage window' using errcode = '22023'; end if;

  insert into public.billing_usage_counters (owner_id, scope_kind, scope_id, limit_key, window_start)
    values (p_owner_id, p_scope_kind, p_scope_id, p_limit_key, v_window_start) on conflict do nothing;
  select counter.* into v_counter from public.billing_usage_counters counter
    where counter.owner_id = p_owner_id and counter.scope_kind = p_scope_kind and counter.scope_id = p_scope_id
      and counter.limit_key = p_limit_key and counter.window_start = v_window_start for update;
  select reservation.* into v_reservation from public.billing_usage_reservations reservation
    where reservation.owner_id = p_owner_id and reservation.scope_kind = p_scope_kind and reservation.scope_id = p_scope_id
      and reservation.limit_key = p_limit_key and reservation.window_start = v_window_start
      and reservation.idempotency_key = p_idempotency_key;
  if found then
    if v_reservation.reserved_units <> p_units then raise exception 'usage idempotency key conflict' using errcode = '23505'; end if;
    reservation_id := v_reservation.id;
    duplicate := true;
    remaining_units := greatest(0, v_limit.limit_value - v_counter.consumed_units - v_counter.reserved_units);
    unit := v_limit.unit;
    window_start := v_window_start;
    return next;
    return;
  end if;
  if v_counter.consumed_units + v_counter.reserved_units + p_units > v_limit.limit_value then
    raise exception 'usage limit exceeded' using errcode = 'P0001';
  end if;
  insert into public.billing_usage_reservations (
    owner_id, scope_kind, scope_id, limit_key, window_start, idempotency_key, reserved_units, status
  ) values (p_owner_id, p_scope_kind, p_scope_id, p_limit_key, v_window_start, p_idempotency_key, p_units, 'reserved')
    returning id into reservation_id;
  update public.billing_usage_counters as counter set reserved_units = counter.reserved_units + p_units, updated_at = now()
    where counter.owner_id = p_owner_id and counter.scope_kind = p_scope_kind and counter.scope_id = p_scope_id
      and counter.limit_key = p_limit_key and counter.window_start = v_window_start
    returning v_limit.limit_value - counter.consumed_units - counter.reserved_units into remaining_units;
  duplicate := false;
  unit := v_limit.unit;
  window_start := v_window_start;
  return next;
end;
$$;

create or replace function public.settle_billing_usage(p_owner_id uuid, p_reservation_id uuid, p_actual_units bigint)
returns table (duplicate boolean, consumed_units bigint, reserved_units bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_reservation public.billing_usage_reservations%rowtype;
  v_counter public.billing_usage_counters%rowtype;
begin
  select reservation.* into v_reservation from public.billing_usage_reservations reservation
    where reservation.id = p_reservation_id and reservation.owner_id = p_owner_id for update;
  if not found then raise exception 'usage reservation not found' using errcode = '42501'; end if;
  select counter.* into v_counter from public.billing_usage_counters counter
    where counter.owner_id = v_reservation.owner_id and counter.scope_kind = v_reservation.scope_kind
      and counter.scope_id = v_reservation.scope_id and counter.limit_key = v_reservation.limit_key
      and counter.window_start = v_reservation.window_start for update;
  if v_reservation.status <> 'reserved' then
    duplicate := true;
    consumed_units := v_counter.consumed_units;
    reserved_units := v_counter.reserved_units;
    return next;
    return;
  end if;
  if p_actual_units is null or p_actual_units < 0 or p_actual_units > v_reservation.reserved_units then
    raise exception 'invalid usage settlement' using errcode = '22023';
  end if;
  update public.billing_usage_counters as counter set
    reserved_units = counter.reserved_units - v_reservation.reserved_units,
    consumed_units = counter.consumed_units + p_actual_units, updated_at = now()
  where counter.owner_id = v_reservation.owner_id and counter.scope_kind = v_reservation.scope_kind
    and counter.scope_id = v_reservation.scope_id and counter.limit_key = v_reservation.limit_key
    and counter.window_start = v_reservation.window_start
  returning counter.consumed_units, counter.reserved_units into consumed_units, reserved_units;
  update public.billing_usage_reservations set status = 'settled', actual_units = p_actual_units, settled_at = now()
    where id = v_reservation.id;
  duplicate := false;
  return next;
end;
$$;

create or replace function public.reconcile_billing_usage(
  p_owner_id uuid, p_scope_kind text, p_scope_id uuid, p_limit_key text, p_window_start timestamptz
)
returns table (consumed_units bigint, reserved_units bigint, repaired boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_counter public.billing_usage_counters%rowtype;
  v_consumed bigint;
  v_reserved bigint;
begin
  select counter.* into v_counter from public.billing_usage_counters counter where counter.owner_id = p_owner_id
    and counter.scope_kind = p_scope_kind and counter.scope_id = p_scope_id and counter.limit_key = p_limit_key
    and counter.window_start = p_window_start for update;
  if not found then raise exception 'usage counter not found' using errcode = 'P0001'; end if;
  select coalesce(sum(reservation.actual_units), 0) into v_consumed from public.billing_usage_reservations reservation
    where reservation.owner_id = p_owner_id and reservation.scope_kind = p_scope_kind and reservation.scope_id = p_scope_id
      and reservation.limit_key = p_limit_key and reservation.window_start = p_window_start and reservation.status = 'settled';
  select coalesce(sum(reservation.reserved_units), 0) into v_reserved from public.billing_usage_reservations reservation
    where reservation.owner_id = p_owner_id and reservation.scope_kind = p_scope_kind and reservation.scope_id = p_scope_id
      and reservation.limit_key = p_limit_key and reservation.window_start = p_window_start and reservation.status = 'reserved';
  repaired := v_counter.consumed_units <> v_consumed or v_counter.reserved_units <> v_reserved;
  update public.billing_usage_counters as counter set consumed_units = v_consumed, reserved_units = v_reserved, updated_at = now()
    where counter.owner_id = p_owner_id and counter.scope_kind = p_scope_kind and counter.scope_id = p_scope_id
      and counter.limit_key = p_limit_key and counter.window_start = p_window_start;
  return query select v_consumed, v_reserved, repaired;
end;
$$;

create or replace function public.enforce_storage_plan_limit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan_id text;
  v_limit bigint;
  v_used bigint;
  v_reserved bigint;
  v_rows integer;
begin
  if tg_op <> 'INSERT' or new.status <> 'pending_upload' then return new; end if;
  perform public.ensure_billing_account(new.owner_id);
  select account.plan_id into v_plan_id from public.billing_account_state account
    join public.billing_plan_catalog plan on plan.plan_id = account.plan_id and plan.enabled
      and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
    where account.owner_id = new.owner_id and account.status in ('free', 'active', 'trialing')
      and (account.status = 'free' or account.current_period_end is null or account.current_period_end > now());
  if not found then raise exception 'storage entitlement unavailable' using errcode = 'P0001'; end if;
  select rule.limit_value into v_limit from public.billing_plan_limits rule
    where rule.plan_id = v_plan_id and rule.limit_key = 'storage.bytes'
      and rule.scope_kind = 'workspace' and rule.unit = 'byte';
  if not found then raise exception 'storage plan limit is not configured' using errcode = 'P0001'; end if;
  execute 'select used_bytes, reserved_bytes from public.storage_quota_limits where owner_id = $1 and workspace_id = $2 for update'
    into v_used, v_reserved using new.owner_id, new.workspace_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'storage quota is not provisioned' using errcode = 'P0001'; end if;
  if v_used + v_reserved + new.expected_bytes > v_limit then
    raise exception 'storage plan limit exceeded' using errcode = 'P0001';
  end if;
  execute 'update public.storage_quota_limits set max_bytes = $1, updated_at = now() where owner_id = $2 and workspace_id = $3'
    using v_limit, new.owner_id, new.workspace_id;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.storage_assets') is not null and to_regclass('public.storage_quota_limits') is not null then
    execute 'drop trigger if exists storage_plan_limit_guard on public.storage_assets';
    execute 'create trigger storage_plan_limit_guard before insert on public.storage_assets for each row execute function public.enforce_storage_plan_limit()';
  end if;
end;
$$;

create or replace function public.record_monetag_consent(p_owner_id uuid, p_granted boolean, p_policy_version text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_updated_at timestamptz;
begin
  if p_policy_version is null or char_length(p_policy_version) not between 1 and 80 then
    raise exception 'invalid consent policy version' using errcode = '22023';
  end if;
  insert into public.monetag_consent_states (owner_id, granted, policy_version)
    values (p_owner_id, p_granted, p_policy_version)
  on conflict (owner_id) do update set granted = excluded.granted,
    policy_version = excluded.policy_version, updated_at = now()
  returning updated_at into v_updated_at;
  return v_updated_at;
end;
$$;

create or replace function public.monetag_placement_eligible(p_owner_id uuid, p_route_path text)
returns table (eligible boolean, zone_id text, ad_format text)
language sql stable security definer set search_path = '' as $$
  select coalesce(settings.monetag_enabled and placement.enabled and not plan.is_paid and plan.ads_eligible and consent.granted, false),
    case when settings.monetag_enabled and placement.enabled and not plan.is_paid and plan.ads_eligible and consent.granted then placement.zone_id else null end,
    case when settings.monetag_enabled and placement.enabled and not plan.is_paid and plan.ads_eligible and consent.granted then placement.ad_format else null end
  from public.billing_platform_settings settings
  left join public.billing_account_state account on account.owner_id = p_owner_id
  left join public.billing_plan_catalog plan on plan.plan_id = account.plan_id and plan.enabled
    and plan.is_free and not plan.is_paid and plan.ads_eligible and plan.effective_from <= now()
    and (plan.effective_until is null or plan.effective_until > now())
  left join public.monetag_consent_states consent on consent.owner_id = p_owner_id and consent.granted
  left join public.monetag_placements placement on placement.route_path = p_route_path and placement.enabled
  where settings.singleton_id = 1
    and p_route_path not like '/app/%'
    and p_route_path not like '/api/%'
    and p_route_path not like '/auth/%'
    and p_route_path not like '/checkout%'
    and p_route_path not like '/billing%'
    and p_route_path not like '/login%'
    and p_route_path not like '/register%'
    and p_route_path not like '/security%'
    and p_route_path not like '/admin%'
    and p_route_path not like '/settings%'
    and p_route_path not like '/documents%'
    and p_route_path !~* '^/([^/]+/)*(admin|settings|documents|security|billing|checkout|login|register|verify-email|forgot-password|reset-password)(/|$)'
  limit 1
$$;

revoke all on function public.billing_entitlement(uuid, text) from public, anon, authenticated;
revoke all on function public.apply_polar_billing_event(text, text, text, text, uuid, timestamptz, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.begin_polar_refund(uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.finish_polar_refund(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.ensure_billing_account(uuid) from public, anon, authenticated;
revoke all on function public.grant_usage_credits(uuid, text, uuid, text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.reject_credit_ledger_mutation() from public, anon, authenticated, service_role;
revoke all on function public.reserve_usage_credits(uuid, text, uuid, text, bigint, text) from public, anon, authenticated;
revoke all on function public.settle_usage_credits(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.release_usage_credits(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.reverse_usage_credits(uuid, uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.reconcile_usage_credit_account(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.reserve_billing_usage(uuid, text, uuid, text, bigint, text) from public, anon, authenticated;
revoke all on function public.settle_billing_usage(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.reconcile_billing_usage(uuid, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.enforce_storage_plan_limit() from public, anon, authenticated;
revoke all on function public.record_monetag_consent(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.monetag_placement_eligible(uuid, text) from public, anon, authenticated;
grant execute on function public.billing_entitlement(uuid, text) to service_role;
grant execute on function public.apply_polar_billing_event(text, text, text, text, uuid, timestamptz, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.begin_polar_refund(uuid, bigint, text, text) to service_role;
grant execute on function public.finish_polar_refund(uuid, uuid, text) to service_role;
grant execute on function public.ensure_billing_account(uuid) to service_role;
grant execute on function public.grant_usage_credits(uuid, text, uuid, text, bigint, text, text) to service_role;
grant execute on function public.reserve_usage_credits(uuid, text, uuid, text, bigint, text) to service_role;
grant execute on function public.settle_usage_credits(uuid, uuid, bigint, text) to service_role;
grant execute on function public.release_usage_credits(uuid, uuid, text) to service_role;
grant execute on function public.reverse_usage_credits(uuid, uuid, bigint, text, text) to service_role;
grant execute on function public.reconcile_usage_credit_account(uuid, text, uuid, text) to service_role;
grant execute on function public.reserve_billing_usage(uuid, text, uuid, text, bigint, text) to service_role;
grant execute on function public.settle_billing_usage(uuid, uuid, bigint) to service_role;
grant execute on function public.reconcile_billing_usage(uuid, text, uuid, text, timestamptz) to service_role;
grant execute on function public.record_monetag_consent(uuid, boolean, text) to service_role;
grant execute on function public.monetag_placement_eligible(uuid, text) to service_role;
