-- 0103_company_media_policy.sql
--
-- The company-media write policy (0006) never matched anything.
--
-- Inside its `exists (select 1 from public.companies c where … )`, the bare
-- `name` in `storage.foldername(name)` resolves to the innermost FROM first —
-- companies.name, the company's display name — not storage.objects.name, the
-- file path. So the policy compared a company id with the folder part of a
-- company *name*, which is never equal, and an owner could never upload a
-- logo or a gallery photo. (Found by supabase/tests/db/04_chat_and_storage,
-- run on a real Postgres; no client uploads there yet, which is why it never
-- surfaced.) Qualifying the column fixes it; who may write is unchanged: the
-- owner of the company whose id is the path's first folder.

drop policy if exists "company owner can write company-media" on storage.objects;
create policy "company owner can write company-media"
  on storage.objects for all to authenticated
  using (
    bucket_id = 'company-media'
    and exists (
      select 1 from public.companies c
      where c.id::text = (storage.foldername(objects.name))[1]
        and c.owner_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'company-media'
    and exists (
      select 1 from public.companies c
      where c.id::text = (storage.foldername(objects.name))[1]
        and c.owner_id = auth.uid()
    )
  );
