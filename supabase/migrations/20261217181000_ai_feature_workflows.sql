create unique index if not exists personal_workspaces_id_owner_feature_fk_idx
  on public.personal_workspaces (id, owner_id);

create table if not exists public.ai_feature_workflows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.personal_workspaces (id) on delete cascade,
  feature text not null check (feature in ('research', 'verify', 'translate', 'assistant')),
  idempotency_key uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'queued' check (status in (
    'submitted', 'queued', 'running', 'retrieving_sources', 'analyzing_evidence', 'preparing_report',
    'completed', 'completed_with_limitations', 'failed', 'cancelled'
  )),
  input jsonb not null check (jsonb_typeof(input) = 'object' and octet_length(input::text) <= 131072),
  result jsonb check (result is null or (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 524288)),
  error_code text check (error_code is null or error_code ~ '^[A-Z0-9_]{1,80}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('completed', 'completed_with_limitations') or result is not null),
  foreign key (workspace_id, owner_id) references public.personal_workspaces (id, owner_id) on delete cascade
);

create unique index if not exists ai_feature_workflows_idempotency_idx
  on public.ai_feature_workflows (owner_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), feature, idempotency_key);
create index if not exists ai_feature_workflows_owner_recent_idx
  on public.ai_feature_workflows (owner_id, workspace_id, feature, created_at desc, id desc);

create table if not exists public.ai_assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.personal_workspaces (id) on delete cascade,
  creation_key uuid not null,
  creation_hash text not null check (creation_hash ~ '^[0-9a-f]{64}$'),
  context_type text not null check (context_type in ('general', 'documents', 'articles', 'research')),
  context_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(context_refs) = 'array' and octet_length(context_refs::text) <= 32768),
  title text not null check (char_length(title) between 1 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, owner_id) references public.personal_workspaces (id, owner_id) on delete cascade
);

create unique index if not exists ai_assistant_conversations_creation_idx
  on public.ai_assistant_conversations (owner_id, coalesce(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), creation_key);
create index if not exists ai_assistant_conversations_owner_recent_idx
  on public.ai_assistant_conversations (owner_id, workspace_id, updated_at desc, id desc);
create unique index if not exists ai_assistant_conversations_id_owner_unique
  on public.ai_assistant_conversations (id, owner_id);
create unique index if not exists ai_assistant_conversations_id_owner_workspace_unique
  on public.ai_assistant_conversations (id, owner_id, workspace_id);

create table if not exists public.ai_assistant_messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.personal_workspaces (id) on delete cascade,
  conversation_id uuid not null references public.ai_assistant_conversations (id) on delete cascade,
  request_key uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 100000),
  citations jsonb not null default '[]'::jsonb check (jsonb_typeof(citations) = 'array' and octet_length(citations::text) <= 65536),
  follow_up_prompts jsonb not null default '[]'::jsonb check (jsonb_typeof(follow_up_prompts) = 'array' and octet_length(follow_up_prompts::text) <= 16384),
  created_at timestamptz not null default now(),
  unique (owner_id, conversation_id, request_key),
  foreign key (conversation_id, owner_id) references public.ai_assistant_conversations (id, owner_id) on delete cascade,
  foreign key (conversation_id, owner_id, workspace_id) references public.ai_assistant_conversations (id, owner_id, workspace_id) on delete cascade,
  foreign key (workspace_id, owner_id) references public.personal_workspaces (id, owner_id) on delete cascade
);

create index if not exists ai_assistant_messages_conversation_order_idx
  on public.ai_assistant_messages (owner_id, conversation_id, created_at, id);

alter table public.ai_feature_workflows enable row level security;
alter table public.ai_assistant_conversations enable row level security;
alter table public.ai_assistant_messages enable row level security;

revoke all on public.ai_feature_workflows, public.ai_assistant_conversations, public.ai_assistant_messages from public, anon, authenticated;
grant select on public.ai_feature_workflows, public.ai_assistant_conversations, public.ai_assistant_messages to authenticated;
grant all on public.ai_feature_workflows, public.ai_assistant_conversations, public.ai_assistant_messages to service_role;

create policy "Owners can read their AI feature workflows"
  on public.ai_feature_workflows for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their assistant conversations"
  on public.ai_assistant_conversations for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners can read their assistant messages"
  on public.ai_assistant_messages for select to authenticated
  using (owner_id = (select auth.uid()));
