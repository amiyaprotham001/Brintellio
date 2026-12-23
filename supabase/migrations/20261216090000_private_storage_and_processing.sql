create table if not exists public.storage_quota_limits (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  max_bytes bigint not null check (max_bytes >= 0),
  used_bytes bigint not null default 0 check (used_bytes >= 0),
  reserved_bytes bigint not null default 0 check (reserved_bytes >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, workspace_id)
);

create table if not exists public.storage_assets (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  provider_id text not null check (provider_id in ('supabase-storage', 'cloudinary-images')),
  bucket text not null,
  object_key text not null,
  kind text not null check (kind in ('document', 'image', 'audio')),
  privacy text not null check (privacy in ('private', 'public-approved')),
  original_filename text not null check (char_length(original_filename) between 1 and 120),
  declared_mime_type text not null,
  detected_mime_type text,
  expected_bytes bigint not null check (expected_bytes > 0),
  actual_bytes bigint check (actual_bytes is null or actual_bytes >= 0),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('pending_upload', 'queued', 'processing', 'ready', 'quarantined', 'failed', 'deleting')),
  processing_version text,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, bucket, object_key),
  check (provider_id <> 'cloudinary-images' or (kind = 'image' and privacy = 'public-approved')),
  check (privacy <> 'private' or provider_id = 'supabase-storage')
);

create index if not exists storage_assets_owner_recent_idx
  on public.storage_assets (owner_id, workspace_id, created_at desc);
create index if not exists storage_assets_dedupe_idx
  on public.storage_assets (owner_id, workspace_id, sha256, processing_version)
  where status = 'ready';

create table if not exists public.storage_quota_reservations (
  asset_id uuid primary key references public.storage_assets (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  reserved_bytes bigint not null check (reserved_bytes > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.storage_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid not null references public.storage_assets (id) on delete cascade,
  job_type text not null check (job_type in ('document_process', 'audio_process', 'image_process', 'asset_delete')),
  processing_version text not null,
  status text not null default 'queued' check (status in ('queued', 'leased', 'succeeded', 'retryable', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  available_at timestamptz not null default now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (asset_id, job_type, processing_version)
);

create index if not exists storage_jobs_claim_idx
  on public.storage_processing_jobs (available_at, created_at)
  where status in ('queued', 'retryable');

create table if not exists public.document_sections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid not null references public.storage_assets (id) on delete cascade,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  processing_version text not null,
  section_number integer not null check (section_number >= 0),
  page_start integer not null check (page_start >= 1),
  page_end integer not null check (page_end >= page_start),
  text_content text not null check (char_length(text_content) <= 12000),
  created_at timestamptz not null default now(),
  unique (asset_id, processing_version, section_number)
);

create table if not exists public.document_pages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid not null references public.storage_assets (id) on delete cascade,
  processing_version text not null,
  page_number integer not null check (page_number between 1 and 200),
  text_content text not null check (char_length(text_content) <= 1000000),
  created_at timestamptz not null default now(),
  unique (asset_id, processing_version, page_number)
);

create table if not exists public.document_processing_cache (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  processing_version text not null,
  pages jsonb not null,
  sections jsonb not null,
  embeddings jsonb,
  created_at timestamptz not null default now(),
  primary key (owner_id, workspace_id, content_hash, processing_version)
);

create table if not exists public.audio_transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  source_asset_ids uuid[] not null default '{}',
  language text not null check (char_length(language) between 1 and 64),
  transcript_text text not null check (char_length(transcript_text) between 1 and 100000),
  created_at timestamptz not null default now()
);

create table if not exists public.audio_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  task text not null check (task in ('text_to_speech', 'speech_to_text', 'audio_briefing', 'audio_summary', 'podcast_generation')),
  source_asset_ids uuid[] not null default '{}',
  language text not null check (char_length(language) between 1 and 64),
  requested_voice text check (requested_voice is null or char_length(requested_voice) <= 128),
  output_format text not null check (output_format in ('audio/mpeg', 'audio/wav', 'audio/ogg')),
  max_duration_ms integer not null check (max_duration_ms between 1 and 1800000),
  provider_id text,
  model_id text,
  result_voice text,
  result_language text,
  duration_ms bigint check (duration_ms is null or duration_ms between 0 and 1800000),
  result_asset_id uuid references public.storage_assets (id) on delete set null,
  transcript_id uuid references public.audio_transcripts (id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'leased', 'succeeded', 'retryable', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  available_at timestamptz not null default now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists document_sections_owner_asset_idx
  on public.document_sections (owner_id, workspace_id, asset_id, processing_version, section_number);
create index if not exists document_sections_full_text_idx
  on public.document_sections using gin (to_tsvector('simple', text_content));
create index if not exists document_pages_owner_asset_idx
  on public.document_pages (owner_id, workspace_id, asset_id, processing_version, page_number);
create index if not exists audio_jobs_claim_idx
  on public.audio_processing_jobs (available_at, created_at)
  where status in ('queued', 'retryable');

create table if not exists public.audio_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid references public.storage_assets (id) on delete set null,
  provider_id text not null,
  model_id text not null,
  voice text,
  language text not null,
  task text not null check (task in ('text_to_speech', 'speech_to_text', 'audio_briefing', 'audio_summary', 'podcast_generation')),
  duration_ms bigint check (duration_ms is null or duration_ms >= 0),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  estimated_cost_micros_usd bigint check (estimated_cost_micros_usd is null or estimated_cost_micros_usd >= 0),
  actual_cost_micros_usd bigint check (actual_cost_micros_usd is null or actual_cost_micros_usd >= 0),
  status text not null check (status in ('succeeded', 'failed', 'usage_unavailable')),
  created_at timestamptz not null default now()
);

create table if not exists public.storage_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  asset_id uuid not null references public.storage_assets (id) on delete cascade,
  operation text not null check (operation in ('upload_grant', 'download_grant')),
  bytes bigint not null check (bytes >= 0),
  created_at timestamptz not null default now()
);

alter table public.storage_quota_limits enable row level security;
alter table public.storage_assets enable row level security;
alter table public.storage_quota_reservations enable row level security;
alter table public.storage_processing_jobs enable row level security;
alter table public.document_sections enable row level security;
alter table public.document_pages enable row level security;
alter table public.document_processing_cache enable row level security;
alter table public.audio_transcripts enable row level security;
alter table public.audio_processing_jobs enable row level security;
alter table public.audio_usage_events enable row level security;
alter table public.storage_usage_events enable row level security;

revoke all on public.storage_quota_limits, public.storage_assets, public.storage_processing_jobs,
  public.document_sections, public.document_pages, public.document_processing_cache,
  public.audio_transcripts, public.audio_processing_jobs, public.audio_usage_events,
  public.storage_quota_reservations from public, anon, authenticated;
grant all on public.storage_quota_limits, public.storage_assets, public.storage_processing_jobs,
  public.document_sections, public.document_pages, public.document_processing_cache,
  public.audio_transcripts, public.audio_processing_jobs, public.audio_usage_events, public.storage_usage_events,
  public.storage_quota_reservations to service_role;
grant select on public.storage_assets, public.document_sections, public.document_pages, public.audio_transcripts, public.audio_processing_jobs to authenticated;

create policy "Owners can read their storage asset metadata"
  on public.storage_assets for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their extracted document sections"
  on public.document_sections for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their extracted document pages"
  on public.document_pages for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their audio transcripts"
  on public.audio_transcripts for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their audio processing status"
  on public.audio_processing_jobs for select to authenticated
  using (owner_id = (select auth.uid()));
grant select on public.storage_usage_events to authenticated;
create policy "Owners can read their storage usage events"
  on public.storage_usage_events for select to authenticated
  using (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'brintellio-private-assets', 'brintellio-private-assets', false, 26214400,
  array['application/pdf', 'text/plain', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4']::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table storage.objects enable row level security;
create policy "Owners can read their private workspace objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'brintellio-private-assets'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.personal_workspaces workspace
      where workspace.id::text = (storage.foldername(storage.objects.name))[2]
        and workspace.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from public.storage_assets asset
      where asset.id::text = (storage.foldername(storage.objects.name))[3]
        and asset.owner_id = (select auth.uid())
        and asset.status = 'ready'
        and asset.bucket = storage.objects.bucket_id
        and asset.object_key = storage.objects.name
    )
  );

create or replace function public.enforce_private_asset_storage_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_owner uuid;
  v_workspace uuid;
  v_size bigint;
  v_old_size bigint := 0;
  v_asset public.storage_assets%rowtype;
  v_asset_id uuid;
  v_quota public.storage_quota_limits%rowtype;
begin
  if tg_op = 'UPDATE' and old.bucket_id = 'brintellio-private-assets'
    and (new.bucket_id <> old.bucket_id or new.name <> old.name) then
    raise exception 'private storage object paths are immutable' using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then
    if old.bucket_id <> 'brintellio-private-assets' then return old; end if;
    v_name := old.name;
    v_size := coalesce(nullif(old.metadata->>'size', '')::bigint, 0);
  else
    if new.bucket_id <> 'brintellio-private-assets' then return new; end if;
    v_name := new.name;
    v_size := coalesce(nullif(new.metadata->>'size', '')::bigint, 0);
    if tg_op = 'UPDATE' then
      v_old_size := coalesce(nullif(old.metadata->>'size', '')::bigint, 0);
    end if;
  end if;
  if v_name !~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$' then
    raise exception 'invalid private object path' using errcode = '22023';
  end if;
  v_owner := split_part(v_name, '/', 1)::uuid;
  v_workspace := split_part(v_name, '/', 2)::uuid;

  select quota.* into v_quota from public.storage_quota_limits quota
    where quota.owner_id = v_owner and quota.workspace_id = v_workspace for update;
  if not found and tg_op = 'DELETE' then return old; end if;
  if not found then raise exception 'storage quota is not provisioned' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.personal_workspaces workspace where workspace.id = v_workspace and workspace.owner_id = v_owner) then
    raise exception 'storage workspace owner mismatch' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    update public.storage_quota_limits set used_bytes = greatest(0, used_bytes - v_size), updated_at = now()
      where owner_id = v_owner and workspace_id = v_workspace;
    return old;
  end if;
  if tg_op = 'INSERT' then
    v_asset_id := split_part(v_name, '/', 3)::uuid;
    select asset.* into v_asset from public.storage_assets asset
      where asset.id = v_asset_id and asset.owner_id = v_owner and asset.workspace_id = v_workspace
        and asset.bucket = new.bucket_id and asset.object_key = new.name and asset.status = 'pending_upload'
      for update;
    if not found or v_size > v_asset.expected_bytes then
      raise exception 'storage upload reservation missing or exceeded' using errcode = '22023';
    end if;
    delete from public.storage_quota_reservations reservation
      where reservation.asset_id = v_asset.id and reservation.expires_at > now();
    if not found then raise exception 'storage upload reservation expired' using errcode = '22023'; end if;
    update public.storage_assets set actual_bytes = v_size where id = v_asset.id;
    update public.storage_quota_limits set
      reserved_bytes = greatest(0, reserved_bytes - v_asset.expected_bytes),
      used_bytes = used_bytes + v_size,
      updated_at = now()
      where owner_id = v_owner and workspace_id = v_workspace;
    return new;
  end if;
  if v_quota.used_bytes - v_old_size + v_size + v_quota.reserved_bytes > v_quota.max_bytes then
    raise exception 'storage quota exceeded' using errcode = 'P0001';
  end if;
  update public.storage_quota_limits set used_bytes = greatest(0, used_bytes - v_old_size + v_size), updated_at = now()
    where owner_id = v_owner and workspace_id = v_workspace;
  return new;
end;
$$;

revoke all on function public.enforce_private_asset_storage_quota() from public, anon, authenticated;
create trigger private_asset_quota_guard
  after insert or update or delete on storage.objects
  for each row execute function public.enforce_private_asset_storage_quota();

create or replace function public.create_storage_asset(
  p_asset_id uuid,
  p_workspace_id uuid,
  p_kind text,
  p_filename text,
  p_mime_type text,
  p_expected_bytes bigint
)
returns setof public.storage_assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_quota public.storage_quota_limits%rowtype;
  v_object_key text;
begin
  if v_owner is null or p_asset_id is null or p_workspace_id is null
    or p_expected_bytes is null or p_expected_bytes < 1 or p_expected_bytes > 26214400
    or p_kind not in ('document', 'image', 'audio')
    or p_filename !~ '^[A-Za-z0-9_-]{1,100}\.(pdf|txt|jpg|png|webp|gif|mp3|wav|ogg|m4a)$' then
    raise exception 'invalid storage upload request' using errcode = '22023';
  end if;
  if not exists (select 1 from public.personal_workspaces workspace where workspace.id = p_workspace_id and workspace.owner_id = v_owner) then
    raise exception 'workspace access denied' using errcode = '42501';
  end if;
  if not (
    (p_kind = 'document' and p_mime_type in ('application/pdf', 'text/plain'))
    or (p_kind = 'image' and p_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'))
    or (p_kind = 'audio' and p_mime_type in ('audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4'))
  ) then
    raise exception 'unsupported media type' using errcode = '22023';
  end if;
  select quota.* into v_quota from public.storage_quota_limits quota
    where quota.owner_id = v_owner and quota.workspace_id = p_workspace_id for update;
  if not found then raise exception 'storage quota is not provisioned' using errcode = 'P0001'; end if;
  with expired as (
    delete from public.storage_quota_reservations reservation
    where reservation.owner_id = v_owner and reservation.workspace_id = p_workspace_id and reservation.expires_at <= now()
    returning reservation.asset_id
  )
  update public.storage_assets asset set status = 'failed', failure_code = 'UPLOAD_GRANT_EXPIRED', updated_at = now()
    from expired where asset.id = expired.asset_id and asset.status = 'pending_upload';
  insert into public.storage_processing_jobs (owner_id, workspace_id, asset_id, job_type, processing_version)
    select asset.owner_id, asset.workspace_id, asset.id, 'asset_delete', 'asset-delete-v1'
    from public.storage_assets asset where asset.status = 'failed' and asset.failure_code = 'UPLOAD_GRANT_EXPIRED'
      and asset.owner_id = v_owner and asset.workspace_id = p_workspace_id
      and not exists (select 1 from storage.objects object where object.bucket_id = asset.bucket and object.name = asset.object_key)
    on conflict (asset_id, job_type, processing_version) do nothing;
  update public.storage_quota_limits quota set reserved_bytes = coalesce((
    select sum(reservation.reserved_bytes) from public.storage_quota_reservations reservation
    where reservation.owner_id = v_owner and reservation.workspace_id = p_workspace_id
  ), 0), updated_at = now()
    where quota.owner_id = v_owner and quota.workspace_id = p_workspace_id returning * into v_quota;
  if v_quota.used_bytes + v_quota.reserved_bytes + p_expected_bytes > v_quota.max_bytes then
    raise exception 'storage quota exceeded' using errcode = 'P0001';
  end if;

  v_object_key := v_owner::text || '/' || p_workspace_id::text || '/' || p_asset_id::text || '/' || p_filename;
  return query insert into public.storage_assets (
    id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
    original_filename, declared_mime_type, expected_bytes, status
  ) values (
    p_asset_id, v_owner, p_workspace_id, 'supabase-storage', 'brintellio-private-assets', v_object_key,
    p_kind, 'private', p_filename, p_mime_type, p_expected_bytes, 'pending_upload'
  ) returning *;
  insert into public.storage_quota_reservations (asset_id, owner_id, workspace_id, reserved_bytes, expires_at)
    values (p_asset_id, v_owner, p_workspace_id, p_expected_bytes, now() + interval '10 minutes');
  update public.storage_quota_limits set reserved_bytes = reserved_bytes + p_expected_bytes, updated_at = now()
    where owner_id = v_owner and workspace_id = p_workspace_id;
end;
$$;

create or replace function public.finalize_storage_upload(p_asset_id uuid, p_processing_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_asset public.storage_assets%rowtype;
  v_size bigint;
  v_job_type text;
begin
  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = v_owner for update;
  if not found then raise exception 'storage asset not found' using errcode = '42501'; end if;
  if v_asset.status = 'queued' then return; end if;
  if v_asset.status <> 'pending_upload' or p_processing_version is null or char_length(p_processing_version) > 120 then
    raise exception 'storage asset state conflict' using errcode = '22023';
  end if;
  select nullif(object.metadata->>'size', '')::bigint into v_size from storage.objects object
    where object.bucket_id = v_asset.bucket and object.name = v_asset.object_key;
  if not found or v_size is null or v_size <> v_asset.expected_bytes then
    raise exception 'uploaded object is missing or has wrong size' using errcode = '22023';
  end if;
  v_job_type := case v_asset.kind when 'document' then 'document_process' when 'audio' then 'audio_process' else 'image_process' end;
  update public.storage_assets set status = 'queued', processing_version = p_processing_version, updated_at = now()
    where id = v_asset.id;
  insert into public.storage_processing_jobs (owner_id, workspace_id, asset_id, job_type, processing_version)
    values (v_asset.owner_id, v_asset.workspace_id, v_asset.id, v_job_type, p_processing_version)
    on conflict (asset_id, job_type, processing_version) do nothing;
end;
$$;

create or replace function public.fail_storage_upload(p_asset_id uuid, p_reason_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_asset public.storage_assets%rowtype;
  v_size bigint;
begin
  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = v_owner for update;
  if not found then return; end if;
  if v_asset.status not in ('pending_upload', 'failed') then raise exception 'storage asset state conflict' using errcode = '22023'; end if;
  update public.storage_assets set status = 'failed', failure_code = case when p_reason_code in ('UPLOAD_GRANT_FAILED', 'UPLOAD_METADATA_MISMATCH') then p_reason_code else 'UPLOAD_FAILED' end, updated_at = now()
    where id = v_asset.id;
  delete from public.storage_quota_reservations reservation where reservation.asset_id = v_asset.id returning reserved_bytes into v_size;
  if found then
    update public.storage_quota_limits set reserved_bytes = greatest(0, reserved_bytes - v_size), updated_at = now()
      where owner_id = v_asset.owner_id and workspace_id = v_asset.workspace_id;
  end if;
  insert into public.storage_processing_jobs (owner_id, workspace_id, asset_id, job_type, processing_version)
    values (v_asset.owner_id, v_asset.workspace_id, v_asset.id, 'asset_delete', 'asset-delete-v1')
    on conflict (asset_id, job_type, processing_version) do update set status = 'queued', attempts = 0, available_at = now(), lease_owner = null, lease_expires_at = null;
end;
$$;

create or replace function public.request_storage_asset_delete(p_asset_id uuid)
returns setof public.storage_assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_asset public.storage_assets%rowtype;
  v_size bigint;
begin
  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = v_owner for update;
  if not found then return; end if;
  if v_asset.status <> 'deleting' then
    update public.storage_assets set status = 'deleting', updated_at = now() where id = v_asset.id returning * into v_asset;
  end if;
  delete from public.storage_quota_reservations reservation where reservation.asset_id = v_asset.id returning reserved_bytes into v_size;
  if found then
    update public.storage_quota_limits set reserved_bytes = greatest(0, reserved_bytes - v_size), updated_at = now()
      where owner_id = v_asset.owner_id and workspace_id = v_asset.workspace_id;
  end if;
  insert into public.storage_processing_jobs (owner_id, workspace_id, asset_id, job_type, processing_version)
    values (v_asset.owner_id, v_asset.workspace_id, v_asset.id, 'asset_delete', 'asset-delete-v1')
    on conflict (asset_id, job_type, processing_version) do update set status = 'queued', attempts = 0, available_at = now(), lease_owner = null, lease_expires_at = null;
  return next v_asset;
end;
$$;

create or replace function public.record_storage_usage(p_asset_id uuid, p_bytes bigint, p_operation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_workspace uuid;
begin
  if p_bytes is null or p_bytes < 0 or p_bytes > 26214400 or p_operation not in ('upload_grant', 'download_grant') then
    raise exception 'invalid storage usage event' using errcode = '22023';
  end if;
  select asset.workspace_id into v_workspace from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = v_owner;
  if not found then raise exception 'storage asset not found' using errcode = '42501'; end if;
  insert into public.storage_usage_events (owner_id, workspace_id, asset_id, operation, bytes)
    values (v_owner, v_workspace, p_asset_id, p_operation, p_bytes);
end;
$$;

create or replace function public.remove_deleted_storage_asset(p_asset_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from storage.objects object join public.storage_assets asset
    on asset.bucket = object.bucket_id and asset.object_key = object.name where asset.id = p_asset_id) then
    raise exception 'storage object still exists' using errcode = 'P0001';
  end if;
  delete from public.storage_assets where id = p_asset_id and status in ('deleting', 'failed');
end;
$$;

revoke all on function public.create_storage_asset(uuid, uuid, text, text, text, bigint) from public, anon;
revoke all on function public.finalize_storage_upload(uuid, text) from public, anon;
revoke all on function public.fail_storage_upload(uuid, text) from public, anon;
revoke all on function public.request_storage_asset_delete(uuid) from public, anon;
revoke all on function public.record_storage_usage(uuid, bigint, text) from public, anon;
revoke all on function public.remove_deleted_storage_asset(uuid) from public, anon, authenticated;
grant execute on function public.create_storage_asset(uuid, uuid, text, text, text, bigint) to authenticated;
grant execute on function public.finalize_storage_upload(uuid, text) to authenticated;
grant execute on function public.fail_storage_upload(uuid, text) to authenticated;
grant execute on function public.request_storage_asset_delete(uuid) to authenticated;
grant execute on function public.record_storage_usage(uuid, bigint, text) to authenticated;
grant execute on function public.remove_deleted_storage_asset(uuid) to service_role;

create or replace function public.claim_storage_processing_job(p_worker_id uuid, p_lease_seconds integer default 60)
returns setof public.storage_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then
    raise exception 'invalid worker lease' using errcode = '22023';
  end if;
  return query
    with candidate as (
      select job.id from public.storage_processing_jobs job
      where job.attempts < job.max_attempts
        and ((job.status in ('queued', 'retryable') and job.available_at <= now())
          or (job.status = 'leased' and job.lease_expires_at < now()))
      order by job.available_at, job.created_at
      for update skip locked
      limit 1
    )
    update public.storage_processing_jobs job
      set status = 'leased', lease_owner = p_worker_id,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempts = job.attempts + 1, updated_at = now()
      from candidate where job.id = candidate.id
      returning job.*;
end;
$$;

create or replace function public.claim_audio_processing_job(p_worker_id uuid, p_lease_seconds integer default 60)
returns setof public.audio_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then
    raise exception 'invalid audio worker lease' using errcode = '22023';
  end if;
  return query
    with candidate as (
      select job.id from public.audio_processing_jobs job
      where job.attempts < job.max_attempts
        and ((job.status in ('queued', 'retryable') and job.available_at <= now())
          or (job.status = 'leased' and job.lease_expires_at < now()))
      order by job.available_at, job.created_at
      for update skip locked
      limit 1
    )
    update public.audio_processing_jobs job
      set status = 'leased', lease_owner = p_worker_id,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempts = job.attempts + 1, updated_at = now()
      from candidate where job.id = candidate.id
      returning job.*;
end;
$$;

revoke all on function public.claim_storage_processing_job(uuid, integer) from public, anon, authenticated;
revoke all on function public.claim_audio_processing_job(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_storage_processing_job(uuid, integer) to service_role;
grant execute on function public.claim_audio_processing_job(uuid, integer) to service_role;
