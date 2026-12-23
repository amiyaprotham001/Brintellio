create table if not exists public.audio_playback_progress (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid not null references public.storage_assets (id) on delete cascade,
  position_seconds double precision not null check (position_seconds >= 0),
  duration_seconds double precision check (duration_seconds is null or duration_seconds > 0),
  completed boolean not null default false,
  last_played_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, workspace_id, asset_id),
  check (duration_seconds is null or position_seconds <= duration_seconds),
  check (not completed or duration_seconds is null or position_seconds = duration_seconds)
);

create index if not exists audio_playback_progress_recent_idx
  on public.audio_playback_progress (owner_id, workspace_id, last_played_at desc, asset_id desc);

create index if not exists audio_processing_jobs_result_owner_idx
  on public.audio_processing_jobs (owner_id, workspace_id, result_asset_id, updated_at desc, id desc)
  where status = 'succeeded' and result_asset_id is not null;

alter table public.audio_playback_progress enable row level security;
revoke all on public.audio_playback_progress from public, anon;
grant select, insert, update, delete on public.audio_playback_progress to authenticated;
grant all on public.audio_playback_progress to service_role;

create policy "Owners manage playback progress for ready private audio"
  on public.audio_playback_progress for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = audio_playback_progress.asset_id
        and asset.owner_id = audio_playback_progress.owner_id
        and asset.workspace_id = audio_playback_progress.workspace_id
        and asset.kind = 'audio' and asset.privacy = 'private' and asset.status = 'ready'
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = audio_playback_progress.asset_id
        and asset.owner_id = audio_playback_progress.owner_id
        and asset.workspace_id = audio_playback_progress.workspace_id
        and asset.kind = 'audio' and asset.privacy = 'private' and asset.status = 'ready'
    )
  );

create table if not exists public.content_alerts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  topic text check (topic is null or char_length(topic) <= 120),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 10),
  source_ids text[] not null default '{}',
  schedule_id text,
  time_zone text,
  status text not null default 'paused' check (status in ('active', 'paused', 'pending', 'failed', 'disabled')),
  next_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, workspace_id, id),
  check (array_position(keywords, null) is null),
  check (array_position(source_ids, null) is null)
);

create index if not exists content_alerts_owner_recent_idx
  on public.content_alerts (owner_id, workspace_id, updated_at desc, id desc);

create table if not exists public.content_alert_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  alert_id uuid not null,
  message text not null check (char_length(btrim(message)) between 1 and 500),
  occurred_at timestamptz not null default now(),
  foreign key (owner_id, workspace_id, alert_id)
    references public.content_alerts (owner_id, workspace_id, id) on delete cascade
);

create index if not exists content_alert_history_recent_idx
  on public.content_alert_history (owner_id, workspace_id, alert_id, occurred_at desc, id desc);

alter table public.content_alerts enable row level security;
alter table public.content_alert_history enable row level security;
revoke all on public.content_alerts, public.content_alert_history from public, anon;
grant select, insert, update, delete on public.content_alerts, public.content_alert_history to authenticated;
grant all on public.content_alerts, public.content_alert_history to service_role;

create policy "Owners manage alerts in their personal workspace"
  on public.content_alerts for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.personal_workspaces workspace
      where workspace.id = content_alerts.workspace_id and workspace.owner_id = content_alerts.owner_id
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.personal_workspaces workspace
      where workspace.id = content_alerts.workspace_id and workspace.owner_id = content_alerts.owner_id
    )
  );

create policy "Owners read alert history in their personal workspace"
  on public.content_alert_history for select to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.content_alerts alert
      where alert.id = content_alert_history.alert_id
        and alert.owner_id = content_alert_history.owner_id
        and alert.workspace_id = content_alert_history.workspace_id
    )
  );
