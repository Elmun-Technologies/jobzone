-- A verified second factor and a current role are both required, including
-- service-backed admin screens. A regular profile role never grants access.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(auth.jwt()->>'aal'='aal2'
    and auth.jwt()->'app_metadata'->>'role'='admin'
    and exists(select 1 from auth.users u where u.id=auth.uid()
      and u.raw_app_meta_data->>'role'='admin'), false);
$$;

-- Append only real visibility changes. No location, contact or raw JWT is stored.
create table private.visibility_history (
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 purpose text not null check (purpose in ('area','offers')),
 enabled boolean not null,
 self_changed boolean not null,
 version text not null default 'visibility-1',
 changed_at timestamptz not null default clock_timestamp()
);
alter table private.visibility_history enable row level security;
revoke all on private.visibility_history from public, anon, authenticated;
create index visibility_history_profile on private.visibility_history(profile_id, changed_at desc);
create function private.save_visibility_change() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 insert into private.visibility_history(profile_id,purpose,enabled,self_changed)
 values(new.profile_id,new.purpose,new.enabled,new.self_changed);
 return new;
end $$;
revoke all on function private.save_visibility_change() from public, anon, authenticated;
create trigger visibility_history after insert or update on private.visibility_choices
 for each row execute function private.save_visibility_change();

-- New entry point keeps web service-role actions closed on older databases.
create function public.admin_assured() returns boolean language sql stable
set search_path=pg_catalog as $$ select public.is_admin() $$;
revoke all on function public.admin_assured() from public, anon;
grant execute on function public.admin_assured() to authenticated;
