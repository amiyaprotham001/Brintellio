create table if not exists public.personal_workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null default 'Personal workspace' check (char_length(btrim(name)) between 1 and 80),
  description text check (description is null or char_length(btrim(description)) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.personal_workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (description is null or char_length(btrim(description)) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_workspace_updated_idx
  on public.projects (workspace_id, updated_at desc, id desc);

alter table public.personal_workspaces enable row level security;
alter table public.projects enable row level security;

grant select, update on public.personal_workspaces to authenticated;
grant select, insert, update, delete on public.projects to authenticated;

create policy "Owners can read their personal workspace"
  on public.personal_workspaces for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "Owners can update their personal workspace"
  on public.personal_workspaces for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can access projects in their personal workspace"
  on public.projects for select to authenticated
  using (exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = projects.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create policy "Owners can create projects in their personal workspace"
  on public.projects for insert to authenticated
  with check (exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = projects.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create policy "Owners can update projects in their personal workspace"
  on public.projects for update to authenticated
  using (exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = projects.workspace_id
      and workspace.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = projects.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create policy "Owners can delete projects in their personal workspace"
  on public.projects for delete to authenticated
  using (exists (
    select 1 from public.personal_workspaces workspace
    where workspace.id = projects.workspace_id
      and workspace.owner_id = (select auth.uid())
  ));

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger personal_workspaces_set_updated_at
  before update on public.personal_workspaces
  for each row execute function public.set_updated_at();

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create or replace function public.create_personal_workspace_for_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.personal_workspaces (owner_id)
  values (new.id)
  on conflict (owner_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_personal_workspace_for_user() from public, anon, authenticated;

create trigger auth_user_create_personal_workspace
  after insert on auth.users
  for each row execute function public.create_personal_workspace_for_user();

insert into public.personal_workspaces (owner_id)
select id from auth.users
on conflict (owner_id) do nothing;
