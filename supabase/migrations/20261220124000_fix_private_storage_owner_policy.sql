drop policy if exists "Owners can read their private workspace objects" on storage.objects;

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
