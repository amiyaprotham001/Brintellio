create table if not exists public.content_sources (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null check (provider_id = 'rss'),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  source_type text not null check (char_length(source_type) between 1 and 80),
  description text check (description is null or char_length(description) <= 2000),
  website_url text not null check (website_url ~ '^https://[^[:space:]]+$'),
  feed_url text not null check (feed_url ~ '^https://[^[:space:]]+$'),
  license_review_status text not null default 'pending' check (license_review_status in ('approved', 'pending', 'denied')),
  license_id text,
  license_url text check (license_url is null or license_url ~ '^https://[^[:space:]]+$'),
  attribution text not null check (char_length(btrim(attribution)) between 1 and 1000),
  excerpt_storage_allowed boolean not null default false,
  excerpt_display_allowed boolean not null default false,
  max_excerpt_chars integer not null default 0 check (max_excerpt_chars between 0 and 1000),
  retention_days integer not null default 30 check (retention_days between 1 and 3650),
  rights_verified_at timestamptz not null,
  enabled boolean not null default false,
  next_fetch_at timestamptz,
  last_retrieved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((license_id is not null or license_url is not null) or not enabled),
  check (not enabled or license_review_status = 'approved'),
  check (max_excerpt_chars = 0 or (excerpt_storage_allowed and excerpt_display_allowed))
);

create index if not exists content_sources_due_idx
  on public.content_sources (next_fetch_at, id)
  where enabled and license_review_status = 'approved';

create table if not exists public.content_articles (
  id uuid primary key,
  source_id uuid not null references public.content_sources (id) on delete restrict,
  provider_record_id text not null check (char_length(provider_record_id) between 1 and 512),
  canonical_url text not null check (canonical_url ~ '^https://[^[:space:]]+$'),
  title text not null check (char_length(btrim(title)) between 1 and 2000),
  excerpt text check (excerpt is null or char_length(excerpt) <= 1000),
  published_at timestamptz,
  retrieved_at timestamptz not null,
  expires_at timestamptz not null,
  canonical_record jsonb not null check (jsonb_typeof(canonical_record) = 'object' and octet_length(canonical_record::text) <= 250000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, provider_record_id),
  unique (source_id, canonical_url),
  check (expires_at > retrieved_at)
);

create index if not exists content_articles_recent_idx
  on public.content_articles (retrieved_at desc, id desc);
create index if not exists content_articles_source_recent_idx
  on public.content_articles (source_id, retrieved_at desc, id desc);
create index if not exists content_articles_expiry_idx
  on public.content_articles (expires_at, id);
create index if not exists content_articles_published_idx
  on public.content_articles (published_at desc, retrieved_at desc, id desc);

create table if not exists public.content_topics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) <= 80),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.content_article_topics (
  article_id uuid not null references public.content_articles (id) on delete cascade,
  topic_id uuid not null references public.content_topics (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id, topic_id)
);
create index if not exists content_article_topics_topic_idx
  on public.content_article_topics (topic_id, article_id);

create table if not exists public.content_topic_follows (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  topic_id uuid not null references public.content_topics (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, workspace_id, topic_id)
);
create index if not exists content_topic_follows_topic_idx
  on public.content_topic_follows (topic_id, owner_id, workspace_id);

create table if not exists public.content_digest_entries (
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  article_id uuid not null references public.content_articles (id) on delete cascade,
  summary_text text check (summary_text is null or char_length(summary_text) <= 1000),
  summary_origin text not null default 'source_provided' check (summary_origin = 'source_provided'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, workspace_id, article_id)
);
create index if not exists content_digest_entries_recent_idx
  on public.content_digest_entries (owner_id, workspace_id, created_at desc, article_id desc);
create index if not exists content_digest_entries_expiry_idx
  on public.content_digest_entries (expires_at);

alter table public.audio_processing_jobs
  add column if not exists title text check (title is null or char_length(btrim(title)) between 1 and 200),
  add column if not exists resource_type text check (resource_type is null or resource_type in ('article', 'document', 'research', 'topic')),
  add column if not exists resource_id uuid,
  add column if not exists resource_title text check (resource_title is null or char_length(btrim(resource_title)) between 1 and 500);

alter table public.audio_processing_jobs
  add constraint audio_job_resource_metadata_complete
  check ((resource_type is null and resource_id is null and resource_title is null)
    or (resource_type is not null and resource_id is not null and resource_title is not null));

alter table public.content_sources enable row level security;
alter table public.content_articles enable row level security;
alter table public.content_topics enable row level security;
alter table public.content_article_topics enable row level security;
alter table public.content_topic_follows enable row level security;
alter table public.content_digest_entries enable row level security;

revoke all on public.content_sources, public.content_articles, public.content_topics,
  public.content_article_topics, public.content_topic_follows, public.content_digest_entries
  from public, anon, authenticated;
grant all on public.content_sources, public.content_articles, public.content_topics,
  public.content_article_topics, public.content_topic_follows, public.content_digest_entries to service_role;
grant select, insert, delete on public.content_topic_follows to authenticated;
grant select on public.content_digest_entries to authenticated;

create policy "Owners manage topic follows in their workspace"
  on public.content_topic_follows for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (select 1 from public.personal_workspaces workspace
      where workspace.id = content_topic_follows.workspace_id and workspace.owner_id = content_topic_follows.owner_id)
  )
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.personal_workspaces workspace
      where workspace.id = content_topic_follows.workspace_id and workspace.owner_id = content_topic_follows.owner_id)
  );

create policy "Owners read digest entries in their workspace"
  on public.content_digest_entries for select to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (select 1 from public.personal_workspaces workspace
      where workspace.id = content_digest_entries.workspace_id and workspace.owner_id = content_digest_entries.owner_id)
  );
