create or replace function public.start_document_processing(
  p_job_id uuid,
  p_lease_owner uuid,
  p_owner_id uuid,
  p_asset_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.storage_processing_jobs%rowtype;
  v_asset public.storage_assets%rowtype;
begin
  select job.* into v_job from public.storage_processing_jobs job
    where job.id = p_job_id and job.owner_id = p_owner_id and job.asset_id = p_asset_id
      and job.job_type = 'document_process' and job.status = 'leased'
      and job.lease_owner = p_lease_owner and job.lease_expires_at > now()
    for update;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;

  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = p_owner_id and asset.workspace_id = v_job.workspace_id
      and asset.kind = 'document' and asset.privacy = 'private' and asset.status in ('queued', 'processing')
    for update;
  if not found then raise exception 'document asset is not queued' using errcode = '42501'; end if;

  update public.storage_assets set status = 'processing', updated_at = now()
    where id = p_asset_id and owner_id = p_owner_id and workspace_id = v_job.workspace_id;
end;
$$;

create or replace function public.complete_document_processing(
  p_job_id uuid,
  p_lease_owner uuid,
  p_owner_id uuid,
  p_workspace_id uuid,
  p_asset_id uuid,
  p_sha256 text,
  p_detected_mime_type text,
  p_processing_version text,
  p_pages jsonb,
  p_sections jsonb,
  p_embeddings jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.storage_processing_jobs%rowtype;
  v_asset public.storage_assets%rowtype;
  v_section_count integer;
begin
  if p_sha256 !~ '^[0-9a-f]{64}$' or p_detected_mime_type not in ('application/pdf', 'text/plain')
    or p_processing_version is null or char_length(p_processing_version) not between 1 and 300
    or jsonb_typeof(p_pages) <> 'array' or jsonb_array_length(p_pages) not between 1 and 200
    or jsonb_typeof(p_sections) <> 'array' or jsonb_array_length(p_sections) not between 1 and 5000
    or (p_embeddings is not null and (jsonb_typeof(p_embeddings) <> 'array' or jsonb_array_length(p_embeddings) <> jsonb_array_length(p_sections))) then
    raise exception 'invalid document processing result' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_pages) page
    where jsonb_typeof(page->'pageNumber') <> 'number'
      or (case when page->>'pageNumber' ~ '^[1-9][0-9]{0,2}$' then (page->>'pageNumber')::integer else 0 end) not between 1 and 200
      or jsonb_typeof(page->'text') <> 'string' or char_length(page->>'text') > 1000000
  ) or exists (
    select 1 from jsonb_array_elements(p_sections) section
    where jsonb_typeof(section->'sectionNumber') <> 'number'
      or (case when section->>'sectionNumber' ~ '^(0|[1-9][0-9]{0,8})$' then (section->>'sectionNumber')::integer else -1 end) < 0
      or jsonb_typeof(section->'pageStart') <> 'number'
      or (case when section->>'pageStart' ~ '^[1-9][0-9]{0,2}$' then (section->>'pageStart')::integer else 0 end) not between 1 and 200
      or jsonb_typeof(section->'pageEnd') <> 'number'
      or (case when section->>'pageEnd' ~ '^[1-9][0-9]{0,2}$' then (section->>'pageEnd')::integer else 0 end) not between 1 and 200
      or (case when section->>'pageEnd' ~ '^[1-9][0-9]{0,2}$' and section->>'pageStart' ~ '^[1-9][0-9]{0,2}$'
        then (section->>'pageEnd')::integer < (section->>'pageStart')::integer else true end)
      or not exists (select 1 from jsonb_array_elements(p_pages) page where page->>'pageNumber' = section->>'pageStart')
      or not exists (select 1 from jsonb_array_elements(p_pages) page where page->>'pageNumber' = section->>'pageEnd')
      or jsonb_typeof(section->'text') <> 'string' or char_length(section->>'text') not between 1 and 12000
  ) then
    raise exception 'invalid extracted document content' using errcode = '22023';
  end if;

  select job.* into v_job from public.storage_processing_jobs job
    where job.id = p_job_id and job.owner_id = p_owner_id and job.workspace_id = p_workspace_id
      and job.asset_id = p_asset_id and job.job_type = 'document_process'
      and job.status = 'leased' and job.lease_owner = p_lease_owner and job.lease_expires_at > now()
    for update;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
  select asset.* into v_asset from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = p_owner_id and asset.workspace_id = p_workspace_id
      and asset.kind = 'document' and asset.privacy = 'private' and asset.status = 'processing'
    for update;
  if not found then raise exception 'document asset is not processing' using errcode = '42501'; end if;

  delete from public.document_pages where asset_id = p_asset_id;
  delete from public.document_sections where asset_id = p_asset_id;
  insert into public.document_pages (owner_id, workspace_id, asset_id, processing_version, page_number, text_content)
    select p_owner_id, p_workspace_id, p_asset_id, p_processing_version,
      (page->>'pageNumber')::integer, page->>'text'
    from jsonb_array_elements(p_pages) page;
  insert into public.document_sections (owner_id, workspace_id, asset_id, content_hash, processing_version, section_number, page_start, page_end, text_content)
    select p_owner_id, p_workspace_id, p_asset_id, p_sha256, p_processing_version,
      (section->>'sectionNumber')::integer, (section->>'pageStart')::integer,
      (section->>'pageEnd')::integer, section->>'text'
    from jsonb_array_elements(p_sections) section;
  get diagnostics v_section_count = row_count;

  insert into public.document_processing_cache (owner_id, workspace_id, content_hash, processing_version, pages, sections, embeddings)
    values (p_owner_id, p_workspace_id, p_sha256, p_processing_version, p_pages, p_sections, p_embeddings)
    on conflict (owner_id, workspace_id, content_hash, processing_version)
    do update set pages = excluded.pages, sections = excluded.sections, embeddings = excluded.embeddings, created_at = now();

  update public.storage_assets set status = 'ready', sha256 = p_sha256, detected_mime_type = p_detected_mime_type,
    processing_version = p_processing_version, failure_code = null, updated_at = now()
    where id = p_asset_id and owner_id = p_owner_id and workspace_id = p_workspace_id and status = 'processing';
  if not found or v_section_count < 1 then raise exception 'document result was not committed' using errcode = 'P0001'; end if;
  update public.storage_processing_jobs set status = 'succeeded', lease_owner = null, lease_expires_at = null,
    error_code = null, updated_at = now()
    where id = p_job_id and owner_id = p_owner_id and workspace_id = p_workspace_id
      and asset_id = p_asset_id and status = 'leased' and lease_owner = p_lease_owner;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
end;
$$;

create or replace function public.fail_document_processing(
  p_job_id uuid,
  p_lease_owner uuid,
  p_owner_id uuid,
  p_workspace_id uuid,
  p_asset_id uuid,
  p_status text,
  p_error_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.storage_processing_jobs%rowtype;
begin
  if p_status not in ('failed', 'quarantined') or p_error_code !~ '^[A-Z0-9_]{1,80}$' then
    raise exception 'invalid document failure state' using errcode = '22023';
  end if;
  select job.* into v_job from public.storage_processing_jobs job
    where job.id = p_job_id and job.owner_id = p_owner_id and job.workspace_id = p_workspace_id
      and job.asset_id = p_asset_id and job.job_type = 'document_process'
      and job.status = 'leased' and job.lease_owner = p_lease_owner and job.lease_expires_at > now()
    for update;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
  update public.storage_assets set status = p_status, failure_code = p_error_code, updated_at = now()
    where id = p_asset_id and owner_id = p_owner_id and workspace_id = p_workspace_id and status in ('queued', 'processing');
  if not found then raise exception 'document asset is not processable' using errcode = '42501'; end if;
  update public.storage_processing_jobs set status = 'failed', lease_owner = null, lease_expires_at = null,
    error_code = p_error_code, updated_at = now()
    where id = p_job_id and owner_id = p_owner_id and workspace_id = p_workspace_id
      and asset_id = p_asset_id and status = 'leased' and lease_owner = p_lease_owner;
  if not found then raise exception 'document processing lease lost' using errcode = '42501'; end if;
end;
$$;

create or replace function public.claim_document_processing_job(p_worker_id uuid, p_lease_seconds integer default 180)
returns setof public.storage_processing_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or p_lease_seconds not between 10 and 300 then
    raise exception 'invalid document worker lease' using errcode = '22023';
  end if;
  return query
    with candidate as (
      select job.id from public.storage_processing_jobs job
      where job.job_type = 'document_process' and job.attempts < job.max_attempts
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

create or replace function public.renew_document_processing_job(p_job_id uuid, p_worker_id uuid, p_lease_seconds integer default 180)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_lease_seconds not between 10 and 300 then
    raise exception 'invalid document worker lease' using errcode = '22023';
  end if;
  update public.storage_processing_jobs set lease_expires_at = now() + make_interval(secs => p_lease_seconds), updated_at = now()
    where id = p_job_id and job_type = 'document_process' and status = 'leased'
      and lease_owner = p_worker_id and lease_expires_at > now();
  return found;
end;
$$;

revoke all on function public.start_document_processing(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.complete_document_processing(uuid, uuid, uuid, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.fail_document_processing(uuid, uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.claim_document_processing_job(uuid, integer) from public, anon, authenticated;
revoke all on function public.renew_document_processing_job(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.start_document_processing(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.complete_document_processing(uuid, uuid, uuid, uuid, uuid, text, text, text, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.fail_document_processing(uuid, uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.claim_document_processing_job(uuid, integer) to service_role;
grant execute on function public.renew_document_processing_job(uuid, uuid, integer) to service_role;
