create table if not exists public.personal_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create unique index if not exists personal_collections_owner_name_idx
  on public.personal_collections (owner_id, lower(name));

create table if not exists public.personal_saved_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  resource_type text not null check (resource_type = 'document'),
  resource_id uuid not null references public.storage_assets (id) on delete cascade,
  resource_title text not null check (char_length(resource_title) between 1 and 500),
  collection_id uuid,
  tags text[] not null default '{}',
  saved_at timestamptz not null default now(),
  unique (owner_id, resource_type, resource_id),
  foreign key (owner_id, collection_id) references public.personal_collections (owner_id, id) on delete set null (collection_id)
);

create table if not exists public.personal_annotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  kind text not null check (kind in ('note', 'highlight')),
  title text check (title is null or char_length(title) <= 120),
  body text not null check (char_length(body) between 1 and 10000),
  highlighted_text text check (highlighted_text is null or char_length(highlighted_text) between 1 and 5000),
  resource_type text not null check (resource_type = 'document'),
  resource_id uuid not null references public.storage_assets (id) on delete cascade,
  source_reference jsonb,
  collection_id uuid,
  origin text not null default 'user' check (origin = 'user'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'highlight' and highlighted_text is not null) or (kind = 'note' and highlighted_text is null)),
  foreign key (owner_id, collection_id) references public.personal_collections (owner_id, id) on delete set null (collection_id)
);

create index if not exists personal_saved_items_owner_recent_idx
  on public.personal_saved_items (owner_id, workspace_id, saved_at desc, id desc);
create index if not exists personal_saved_items_collection_idx
  on public.personal_saved_items (owner_id, collection_id, saved_at desc, id desc);
create index if not exists personal_annotations_owner_recent_idx
  on public.personal_annotations (owner_id, workspace_id, updated_at desc, id desc);
create index if not exists personal_annotations_resource_idx
  on public.personal_annotations (owner_id, resource_type, resource_id, updated_at desc);
create index if not exists personal_annotations_full_text_idx
  on public.personal_annotations using gin (to_tsvector('simple', coalesce(title, '') || ' ' || body || ' ' || coalesce(highlighted_text, '')));

alter table public.personal_collections enable row level security;
alter table public.personal_saved_items enable row level security;
alter table public.personal_annotations enable row level security;

revoke all on public.personal_collections, public.personal_saved_items, public.personal_annotations from public, anon;
grant select, insert, update, delete on public.personal_collections, public.personal_saved_items, public.personal_annotations to authenticated;
grant all on public.personal_collections, public.personal_saved_items, public.personal_annotations to service_role;

create policy "Owners manage personal collections"
  on public.personal_collections for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners manage saved ready documents"
  on public.personal_saved_items for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = personal_saved_items.resource_id and asset.owner_id = personal_saved_items.owner_id
        and asset.workspace_id = personal_saved_items.workspace_id and asset.kind = 'document' and asset.status = 'ready'
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = personal_saved_items.resource_id and asset.owner_id = personal_saved_items.owner_id
        and asset.workspace_id = personal_saved_items.workspace_id and asset.kind = 'document' and asset.status = 'ready'
    )
    and (collection_id is null or exists (
      select 1 from public.personal_collections collection
      where collection.id = personal_saved_items.collection_id and collection.owner_id = personal_saved_items.owner_id
    ))
  );

create policy "Owners manage annotations on ready documents"
  on public.personal_annotations for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = personal_annotations.resource_id and asset.owner_id = personal_annotations.owner_id
        and asset.workspace_id = personal_annotations.workspace_id and asset.kind = 'document' and asset.status = 'ready'
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.storage_assets asset
      where asset.id = personal_annotations.resource_id and asset.owner_id = personal_annotations.owner_id
        and asset.workspace_id = personal_annotations.workspace_id and asset.kind = 'document' and asset.status = 'ready'
    )
    and (collection_id is null or exists (
      select 1 from public.personal_collections collection
      where collection.id = personal_annotations.collection_id and collection.owner_id = personal_annotations.owner_id
    ))
  );

create or replace function public.search_owned_documents(
  p_query text,
  p_cursor_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 50
)
returns table (asset_id uuid, title text, snippet text, matched_at timestamptz)
language sql
stable
set search_path = ''
as $$
  with parsed_query as (
    select websearch_to_tsquery('simple', p_query) as value
  ), matching as (
    select asset.id as matched_asset_id,
      asset.original_filename as matched_title,
      max(section.created_at) as latest_match,
      max(ts_rank_cd(to_tsvector('simple', section.text_content), parsed_query.value)) as match_rank,
      (array_agg(section.text_content order by ts_rank_cd(to_tsvector('simple', section.text_content), parsed_query.value) desc))[1] as matched_text
    from public.document_sections section
    join public.storage_assets asset on asset.id = section.asset_id
    cross join parsed_query
    where asset.owner_id = (select auth.uid())
      and asset.workspace_id = section.workspace_id
      and section.owner_id = asset.owner_id
      and asset.kind = 'document'
      and asset.status = 'ready'
      and to_tsvector('simple', section.text_content) @@ parsed_query.value
    group by asset.id, asset.original_filename
  )
  select matching.matched_asset_id,
    matching.matched_title,
    left(ts_headline('simple', matching.matched_text, (select value from parsed_query), 'MaxWords=36, MinWords=12, ShortWord=2, MaxFragments=1'), 320),
    matching.latest_match
  from matching
  where (p_cursor_at is null or matching.latest_match < p_cursor_at
    or (matching.latest_match = p_cursor_at and matching.matched_asset_id < p_cursor_id))
  order by matching.latest_match desc, matching.matched_asset_id desc
  limit least(greatest(p_limit, 1), 51);
$$;

revoke all on function public.search_owned_documents(text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.search_owned_documents(text, timestamptz, uuid, integer) to authenticated;
