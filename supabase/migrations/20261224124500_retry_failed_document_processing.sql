create or replace function public.retry_failed_document_processing(p_asset_id uuid)
returns setof public.storage_assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_asset public.storage_assets%rowtype;
  v_job public.storage_processing_jobs%rowtype;
begin
  if v_owner is null or p_asset_id is null then return; end if;

  select asset.* into v_asset
    from public.storage_assets asset
    where asset.id = p_asset_id and asset.owner_id = v_owner
      and asset.kind = 'document' and asset.privacy = 'private'
    for update;
  if not found then return; end if;

  if v_asset.status in ('queued', 'processing') then
    return next v_asset;
    return;
  end if;
  if v_asset.status <> 'failed'
    or not exists (
      select 1 from storage.objects object
      where object.bucket_id = v_asset.bucket and object.name = v_asset.object_key
        and case
          when object.metadata->>'size' ~ '^[0-9]{1,8}$'
            then (object.metadata->>'size')::integer = v_asset.expected_bytes
          else false
        end
    ) then
    return;
  end if;

  select job.* into v_job
    from public.storage_processing_jobs job
    where job.asset_id = v_asset.id and job.owner_id = v_owner
      and job.workspace_id = v_asset.workspace_id and job.job_type = 'document_process'
      and job.status = 'failed' and job.attempts < 5
    order by job.created_at desc, job.id desc
    limit 1
    for update;
  if not found then return; end if;

  update public.storage_processing_jobs
    set status = 'queued', max_attempts = least(5, greatest(max_attempts, attempts + 1)), available_at = now(), lease_owner = null,
      lease_expires_at = null, error_code = null, updated_at = now()
    where id = v_job.id and status = 'failed';
  if not found then return; end if;

  update public.storage_assets
    set status = 'queued', failure_code = null, updated_at = now()
    where id = v_asset.id and owner_id = v_owner and status = 'failed'
    returning * into v_asset;
  if not found then raise exception 'document retry state changed' using errcode = '40001'; end if;

  return next v_asset;
end;
$$;

revoke all on function public.retry_failed_document_processing(uuid) from public, anon, authenticated;
grant execute on function public.retry_failed_document_processing(uuid) to authenticated;
