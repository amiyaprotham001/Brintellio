alter table public.content_alerts
  add column if not exists last_evaluated_at timestamptz,
  add column if not exists lease_owner uuid,
  add column if not exists lease_expires_at timestamptz;

update public.content_alerts
set status = 'paused', schedule_id = null, time_zone = null, next_run_at = null
where status = 'active'
  and (schedule_id is null or schedule_id not in ('15m', 'hourly', '6h', 'daily') or time_zone is null or next_run_at is null);

alter table public.content_alerts add constraint content_alerts_active_schedule_check
  check (status <> 'active' or (schedule_id is not null and schedule_id in ('15m', 'hourly', '6h', 'daily') and time_zone is not null and next_run_at is not null));

create index if not exists content_alerts_due_idx
  on public.content_alerts (next_run_at, id)
  where status = 'active';

alter table public.content_alert_history
  add column if not exists article_id uuid,
  add column if not exists article_title text,
  add column if not exists article_url text;

create unique index if not exists content_alert_history_article_once_idx
  on public.content_alert_history (alert_id, article_id)
  where article_id is not null;

create table if not exists public.content_alert_preferences (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  channel text not null check (channel in ('inApp', 'email')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (owner_id, workspace_id, channel)
);

alter table public.content_alert_preferences enable row level security;
revoke all on public.content_alert_preferences from public, anon;
grant select, insert, update, delete on public.content_alert_preferences to authenticated;
grant all on public.content_alert_preferences to service_role;

create policy "Owners manage their alert notification preferences"
  on public.content_alert_preferences for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = content_alert_preferences.workspace_id and workspace.owner_id = content_alert_preferences.owner_id
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = content_alert_preferences.workspace_id and workspace.owner_id = content_alert_preferences.owner_id
  ));

create table if not exists public.content_alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  history_id uuid not null references public.content_alert_history (id) on delete cascade,
  channel text not null check (channel in ('email')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  last_error text check (last_error is null or char_length(last_error) <= 80),
  updated_at timestamptz not null default now(),
  unique (history_id, channel)
);

alter table public.content_alert_deliveries enable row level security;
revoke all on public.content_alert_deliveries from public, anon, authenticated;
grant all on public.content_alert_deliveries to service_role;

create or replace function public.cancel_pending_alert_email_on_opt_out()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.channel = 'email' and not new.enabled then
    update public.content_alert_deliveries
      set status = 'failed', attempts = 5, last_error = 'user_opted_out', updated_at = now()
      where owner_id = new.owner_id and workspace_id = new.workspace_id and status in ('queued', 'failed') and attempts < 5;
  end if;
  return new;
end;
$$;

revoke all on function public.cancel_pending_alert_email_on_opt_out() from public, anon, authenticated;
create trigger cancel_pending_alert_email_on_opt_out
  after insert or update of enabled on public.content_alert_preferences
  for each row execute function public.cancel_pending_alert_email_on_opt_out();

create or replace function public.can_access_public_article(p_article_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.content_articles article
    join public.content_sources source on source.id = article.source_id
    where article.id = p_article_id
      and article.expires_at > now()
      and source.enabled
      and source.license_review_status = 'approved'
      and source.attribution <> ''
      and (source.license_id is not null or source.license_url is not null)
      and source.rights_verified_at >= now() - interval '90 days'
  );
$$;

revoke all on function public.can_access_public_article(uuid) from public, anon;
grant execute on function public.can_access_public_article(uuid) to authenticated, service_role;

grant select on public.content_articles, public.content_topics to authenticated;
create policy "Authenticated users read currently approved articles"
  on public.content_articles for select to authenticated
  using (public.can_access_public_article(id));

create or replace function public.can_access_public_topic(p_topic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.content_article_topics link
    where link.topic_id = p_topic_id and public.can_access_public_article(link.article_id)
  );
$$;

revoke all on function public.can_access_public_topic(uuid) from public, anon;
grant execute on function public.can_access_public_topic(uuid) to authenticated, service_role;

create policy "Authenticated users read topics on approved articles"
  on public.content_topics for select to authenticated
  using (public.can_access_public_topic(id));

grant select on public.ai_feature_workflows to authenticated;

create or replace function public.can_access_personal_resource(
  p_owner_id uuid, p_workspace_id uuid, p_resource_type text, p_resource_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner_id = (select auth.uid()) and exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = p_workspace_id and workspace.owner_id = p_owner_id
  ) and case p_resource_type
    when 'document' then exists (
      select 1 from public.storage_assets asset
      where asset.id = p_resource_id and asset.owner_id = p_owner_id and asset.workspace_id = p_workspace_id
        and asset.kind = 'document' and asset.status = 'ready'
    )
    when 'article' then public.can_access_public_article(p_resource_id)
    when 'topic' then exists (
      select 1 from public.content_article_topics link
      where link.topic_id = p_resource_id and public.can_access_public_article(link.article_id)
    )
    when 'research' then exists (
      select 1 from public.ai_feature_workflows workflow
      where workflow.id = p_resource_id and workflow.owner_id = p_owner_id and workflow.workspace_id = p_workspace_id
        and workflow.feature = 'research' and workflow.status in ('completed', 'completed_with_limitations')
    )
    else false
  end;
$$;

revoke all on function public.can_access_personal_resource(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.can_access_personal_resource(uuid, uuid, text, uuid) to authenticated, service_role;

alter table public.personal_saved_items drop constraint if exists personal_saved_items_resource_type_check;
alter table public.personal_saved_items add constraint personal_saved_items_resource_type_check
  check (resource_type in ('article', 'research', 'document', 'topic'));
alter table public.personal_saved_items drop constraint if exists personal_saved_items_resource_id_fkey;
drop policy if exists "Owners manage saved ready documents" on public.personal_saved_items;
create policy "Owners manage accessible saved knowledge resources"
  on public.personal_saved_items for all to authenticated
  using (public.can_access_personal_resource(owner_id, workspace_id, resource_type, resource_id))
  with check (
    public.can_access_personal_resource(owner_id, workspace_id, resource_type, resource_id)
    and (collection_id is null or exists (
      select 1 from public.personal_collections collection
      where collection.id = personal_saved_items.collection_id and collection.owner_id = personal_saved_items.owner_id
    ))
  );

alter table public.personal_annotations drop constraint if exists personal_annotations_resource_type_check;
alter table public.personal_annotations add constraint personal_annotations_resource_type_check
  check (resource_type in ('article', 'research', 'document', 'topic'));
alter table public.personal_annotations drop constraint if exists personal_annotations_resource_id_fkey;
drop policy if exists "Owners manage annotations on ready documents" on public.personal_annotations;
create policy "Owners manage annotations on accessible knowledge resources"
  on public.personal_annotations for all to authenticated
  using (public.can_access_personal_resource(owner_id, workspace_id, resource_type, resource_id))
  with check (
    public.can_access_personal_resource(owner_id, workspace_id, resource_type, resource_id)
    and (collection_id is null or exists (
      select 1 from public.personal_collections collection
      where collection.id = personal_annotations.collection_id and collection.owner_id = personal_annotations.owner_id
    ))
  );

create or replace function public.claim_due_content_alerts(p_lease_owner uuid, p_batch_size integer default 25)
returns setof public.content_alerts
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_lease_owner is null or p_batch_size not between 1 and 100 then
    raise exception 'invalid alert claim' using errcode = '22023';
  end if;
  return query
    with due as (
      select alert.id
      from public.content_alerts alert
      where alert.status = 'active' and alert.next_run_at <= now()
        and (alert.lease_expires_at is null or alert.lease_expires_at <= now())
      order by alert.next_run_at, alert.id
      for update skip locked
      limit p_batch_size
    )
    update public.content_alerts alert
      set lease_owner = p_lease_owner, lease_expires_at = now() + interval '5 minutes'
      from due
      where alert.id = due.id
      returning alert.*;
end;
$$;

create or replace function public.finish_content_alert_run(
  p_alert_id uuid, p_lease_owner uuid, p_last_evaluated_at timestamptz, p_next_run_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.content_alerts
    set last_evaluated_at = p_last_evaluated_at, next_run_at = p_next_run_at,
        lease_owner = null, lease_expires_at = null, updated_at = now()
    where id = p_alert_id and status = 'active' and lease_owner = p_lease_owner;
  return found;
end;
$$;

create or replace function public.release_content_alert_run(p_alert_id uuid, p_lease_owner uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.content_alerts set lease_owner = null, lease_expires_at = null
    where id = p_alert_id and lease_owner = p_lease_owner;
  return found;
end;
$$;

create or replace function public.record_content_alert_match(
  p_alert_id uuid, p_lease_owner uuid, p_article_id uuid, p_article_title text, p_article_url text, p_occurred_at timestamptz
)
returns setof public.content_alert_history
language plpgsql
security definer
set search_path = ''
as $$
declare
  alert_row public.content_alerts%rowtype;
  history_row public.content_alert_history%rowtype;
begin
  select * into alert_row from public.content_alerts
    where id = p_alert_id and status = 'active' and lease_owner = p_lease_owner;
  if not found then return; end if;

  insert into public.content_alert_history (
    owner_id, workspace_id, alert_id, article_id, article_title, article_url, message, occurred_at
  ) values (
    alert_row.owner_id, alert_row.workspace_id, alert_row.id, p_article_id,
    left(p_article_title, 500), p_article_url,
    'Matched "' || left(alert_row.name, 80) || '" with "' || left(p_article_title, 300) || '".', p_occurred_at
  ) on conflict (alert_id, article_id) where article_id is not null do nothing
  returning * into history_row;

  if not found then
    select * into history_row from public.content_alert_history
      where alert_id = alert_row.id and article_id = p_article_id;
  end if;
  if history_row.id is null then return; end if;

  insert into public.content_alert_deliveries (owner_id, workspace_id, history_id, channel)
  select alert_row.owner_id, alert_row.workspace_id, history_row.id, 'email'
  where exists (
    select 1 from public.content_alert_preferences preference
    where preference.owner_id = alert_row.owner_id and preference.workspace_id = alert_row.workspace_id
      and preference.channel = 'email' and preference.enabled
  )
  on conflict (history_id, channel) do nothing;

  return next history_row;
end;
$$;

create or replace function public.prune_expired_content_alert_history()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  pruned_count integer;
begin
  with expired as (
    select history.id from public.content_alert_history history
    left join public.content_articles article on article.id = history.article_id
    left join public.content_sources source on source.id = article.source_id
    where history.article_id is not null and (
      article.id is null or article.expires_at <= now() or source.id is null or not source.enabled
      or source.license_review_status <> 'approved' or source.attribution = ''
      or (source.license_id is null and source.license_url is null)
      or source.rights_verified_at < now() - interval '90 days'
    )
  )
  update public.content_alert_deliveries delivery
    set status = 'failed', attempts = 5, last_error = 'content_expired', updated_at = now()
    where delivery.history_id in (select id from expired) and delivery.status in ('queued', 'failed');

  update public.content_alert_history history
    set article_id = null, article_title = null, article_url = null,
        message = 'Matched an article that has since expired.'
    where history.article_id is not null and not exists (
      select 1 from public.content_articles article
      join public.content_sources source on source.id = article.source_id
      where article.id = history.article_id and article.expires_at > now() and source.enabled
        and source.license_review_status = 'approved' and source.attribution <> ''
        and (source.license_id is not null or source.license_url is not null)
        and source.rights_verified_at >= now() - interval '90 days'
    );
  get diagnostics pruned_count = row_count;
  return pruned_count;
end;
$$;

revoke all on function public.claim_due_content_alerts(uuid, integer) from public, anon, authenticated;
revoke all on function public.finish_content_alert_run(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.release_content_alert_run(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_content_alert_match(uuid, uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.prune_expired_content_alert_history() from public, anon, authenticated;
grant execute on function public.claim_due_content_alerts(uuid, integer) to service_role;
grant execute on function public.finish_content_alert_run(uuid, uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.release_content_alert_run(uuid, uuid) to service_role;
grant execute on function public.record_content_alert_match(uuid, uuid, uuid, text, text, timestamptz) to service_role;
grant execute on function public.prune_expired_content_alert_history() to service_role;
