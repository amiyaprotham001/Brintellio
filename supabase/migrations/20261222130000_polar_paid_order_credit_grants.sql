create table if not exists public.billing_product_credit_grants (
  environment text not null check (environment in ('sandbox', 'production')),
  polar_product_id uuid not null,
  credit_unit text not null check (credit_unit ~ '^[a-z0-9][a-z0-9._-]{0,59}$'),
  credit_units bigint not null check (credit_units > 0),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (environment, polar_product_id, credit_unit),
  foreign key (environment, polar_product_id)
    references public.billing_product_mappings (environment, polar_product_id) on delete cascade
);

alter table public.billing_product_credit_grants enable row level security;
revoke all on public.billing_product_credit_grants from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.billing_product_credit_grants to service_role;

create or replace function public.grant_polar_paid_order_credits(
  p_event_id text,
  p_environment text,
  p_external_customer_id uuid,
  p_order jsonb
)
returns table (outcome text, grants_applied integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_order_id uuid;
  v_product_id uuid;
  v_event public.polar_webhook_events%rowtype;
  v_mapping record;
  v_count integer := 0;
begin
  if p_event_id is null or char_length(p_event_id) not between 1 and 200
    or p_environment is null or p_environment not in ('sandbox', 'production')
    or p_external_customer_id is null or p_order is null
    or p_order->>'status' is distinct from 'paid'
    or nullif(p_order->>'id', '') is null
    or nullif(p_order->>'product_id', '') is null then
    raise exception 'invalid paid Polar order' using errcode = '22023';
  end if;

  v_order_id := (p_order->>'id')::uuid;
  v_product_id := (p_order->>'product_id')::uuid;

  select event.* into v_event from public.polar_webhook_events event
  where event.event_id = p_event_id and event.external_customer_id = p_external_customer_id
    and event.event_type = 'order.paid' and event.processed;
  if not found then raise exception 'verified paid Polar event not found' using errcode = '42501'; end if;

  for v_mapping in
    select credit.credit_unit, credit.credit_units
    from public.billing_product_credit_grants credit
    join public.billing_product_mappings mapping
      on mapping.environment = credit.environment and mapping.polar_product_id = credit.polar_product_id
    join public.billing_plan_catalog plan on plan.plan_id = mapping.plan_id and plan.enabled and plan.is_paid
      and plan.effective_from <= now() and (plan.effective_until is null or plan.effective_until > now())
    where credit.environment = p_environment and credit.polar_product_id = v_product_id
      and credit.enabled and mapping.enabled
  loop
    perform public.grant_usage_credits(
      p_external_customer_id,
      'user',
      p_external_customer_id,
      v_mapping.credit_unit,
      v_mapping.credit_units,
      'polar-order:' || v_order_id::text || ':' || v_mapping.credit_unit,
      v_order_id::text
    );
    v_count := v_count + 1;
  end loop;

  return query select case when v_count = 0 then 'not_configured' else 'applied' end, v_count;
end;
$$;

revoke all on function public.grant_polar_paid_order_credits(text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.grant_polar_paid_order_credits(text, text, uuid, jsonb) to service_role;
