-- 0132. Deploy before the delete-account function. Only Storage's own API
-- removes objects. The database supplies a bounded, deterministic inventory,
-- including nested paths and empty-folder placeholders, with no URL parsing.
create function public.account_storage_batch(p_user uuid)
returns table(bucket_id text, name text)
language sql stable strict security definer set search_path = pg_catalog as $$
  select o.bucket_id, o.name
    from storage.objects o
   where (
       o.bucket_id in ('avatars','intro-videos','resumes','certificates')
       and o.name like p_user::text || '/%'
     ) or (
       -- Chat paths belong to conversations shared by several users. Trust
       -- Storage's uploader field only. Neither message URLs nor file names
       -- prove who owns an attachment.
       o.bucket_id = 'chat-attachments'
       and coalesce(nullif(o.owner_id,''), o.owner::text) = p_user::text
     )
   order by o.bucket_id, o.name, o.id
   limit 100;
$$;
revoke all on function public.account_storage_batch(uuid) from public, anon, authenticated;
grant execute on function public.account_storage_batch(uuid) to service_role;

-- Auth JWTs can outlive their account. Serialize new personal uploads with
-- profile removal. A waiting upload sees no profile once deletion commits.
create function public.account_can_upload()
returns boolean language sql volatile security definer set search_path = pg_catalog as $$
  select exists (select from public.profiles where id = auth.uid() for key share);
$$;
revoke all on function public.account_can_upload() from public, anon;
grant execute on function public.account_can_upload() to authenticated;
create policy "personal upload needs a current profile" on storage.objects
  as restrictive for insert to authenticated with check (
    bucket_id not in ('avatars','intro-videos','resumes','certificates','chat-attachments')
    or (select public.account_can_upload())
  );
create policy "personal replacement needs a current profile" on storage.objects
  as restrictive for update to authenticated with check (
    bucket_id not in ('avatars','intro-videos','resumes','certificates','chat-attachments')
    or (select public.account_can_upload())
  );

-- Apply before the SET NULL and CASCADE actions lose the identifying links.
-- Keep companies, business records, recipients' own messages and other users'
-- attachments. The orphan-company closure trigger from 0096 still runs.
create function public.clean_departing_profile()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  -- Only a superuser may put a custom setting in a function's SET clause, and
  -- the server's migration role is not one. Set both flags in the body.
  v_moderating text := coalesce(current_setting('app.moderating', true), '');
  v_granting   text := coalesce(current_setting('app.granting_verification', true), '');
begin
  if exists (select from public.account_storage_batch(old.id)) then
    raise exception 'account_storage_cleanup_required' using errcode = '23503';
  end if;

  -- 0016/0039 protect these columns even during an FK SET NULL. Without
  -- this step a former verifier/moderator cannot delete their account. The
  -- flags are put back before this trigger returns, and an error rolls them
  -- back with the transaction. Keep the verification and moderation
  -- decisions, unlink only the actor.
  perform set_config('app.moderating', '1', true);
  perform set_config('app.granting_verification', '1', true);
  update public.profiles set worker_verified_by = null where worker_verified_by = old.id and id <> old.id;
  update public.profiles set suspended_by = null where suspended_by = old.id and id <> old.id;
  update public.companies set verified_by = null where verified_by = old.id;
  update public.companies set blocked_by = null where blocked_by = old.id;
  update public.jobs set blocked_by = null where blocked_by = old.id;
  update public.company_reviews set hidden_by = null where hidden_by = old.id;
  update public.worker_reviews set hidden_by = null where hidden_by = old.id;

  delete from public.notifications n
   using public.messages m
   where m.sender_id = old.id and n.type = 'message'
     and n.data->>'message_id' = m.id::text;
  delete from public.notifications n
   using public.applications a
   where a.applicant_id = old.id
     and (n.type = 'new_applicant' or (n.type = 'system' and n.data->>'event' = 'screening_strong'))
     and n.data->>'application_id' = a.id::text;
  delete from public.company_people where profile_id = old.id;
  delete from public.email_deliveries where recipient_id = old.id;
  delete from public.telegram_job_drafts d
   where d.profile_id = old.id
      or (d.profile_id is null and exists (
            select from public.telegram_links l
             where l.profile_id = old.id and l.telegram_chat_id = d.chat_id
          ));
  update public.jobs set contact_phone = null, show_phone_on_listing = false
   where posted_by = old.id and (contact_phone is not null or show_phone_on_listing);
  perform set_config('app.moderating', v_moderating, true);
  perform set_config('app.granting_verification', v_granting, true);
  return old;
end;
$$;
revoke all on function public.clean_departing_profile() from public, anon, authenticated, service_role;
create trigger clean_departing_profile before delete on public.profiles
  for each row execute function public.clean_departing_profile();

-- Older clients call this service-only RPC *before* deletion. Accept that
-- signature but never treat the request, reason or IP as proof of completion.
-- A committed Auth deletion writes exactly one minimal receipt in its own
-- transaction. A failed cascade rolls back the receipt too.
create or replace function public.log_account_deletion(
  p_user uuid, p_reason text default null, p_ip_hash text default null,
  p_meta jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = pg_catalog as $$
begin
  if pg_trigger_depth() > 0 and not exists (select from auth.users where id = p_user) then
    insert into public.account_deletion_log(user_id,meta)
    values (p_user, '{"event":"auth_deleted"}'::jsonb);
  end if;
end;
$$;
revoke all on function public.log_account_deletion(uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.log_account_deletion(uuid,text,text,jsonb) to service_role;

create function public.record_account_deletion()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
begin
  perform public.log_account_deletion(old.id);
  return old;
end;
$$;
revoke all on function public.record_account_deletion() from public, anon, authenticated, service_role;
create trigger record_account_deletion after delete on auth.users
  for each row execute function public.record_account_deletion();

-- Operational retention window, not a statutory period. Historical receipt
-- attempts have unknown outcomes and may include personal text. Hide them
-- immediately from client roles. Expire old rows regardless of their format.
revoke all on public.account_deletion_log from public, anon, authenticated;
grant select (id, user_id, deleted_at) on public.account_deletion_log to authenticated;
drop policy "deletion log readable by admins" on public.account_deletion_log;
create policy "recent deletion receipts for active admins" on public.account_deletion_log
  for select to authenticated using (
    public.is_admin() and exists (
      select from public.profiles p where p.id = auth.uid() and p.suspended_at is null
    ) and meta->>'event' = 'auth_deleted' and deleted_at > now() - interval '30 days'
  );

create function public.prune_account_deletion_log()
returns bigint language sql security definer set search_path = pg_catalog as $$
  with removed as (
    delete from public.account_deletion_log where deleted_at <= now() - interval '30 days'
    returning 1
  ) select count(*) from removed;
$$;
revoke all on function public.prune_account_deletion_log() from public, anon, authenticated;
grant execute on function public.prune_account_deletion_log() to service_role;

-- No extension installation. A host without pg_cron must run the same SQL
-- from a trusted scheduler. Running twice is safe, including after an outage.
do $$
begin
  if exists(select from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('prune-account-deletion-log', '17 * * * *',
                          'select public.prune_account_deletion_log()');
  else
    raise notice 'Schedule select public.prune_account_deletion_log() hourly on this host';
  end if;
exception when insufficient_privilege or undefined_function or invalid_schema_name then
  raise warning 'Unable to schedule receipt cleanup. Schedule select public.prune_account_deletion_log() hourly';
end;
$$;
