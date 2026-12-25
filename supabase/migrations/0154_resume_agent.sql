-- ---------------------------------------------------------------------------
-- 0154_resume_agent.sql
-- What the résumé agent (edge function `resume-agent`) needs from the
-- database: skills saved together with the résumé, and a daily count of what
-- one person spends on the model. The talk itself is not stored.
-- ---------------------------------------------------------------------------

-- Replaces the caller's own skills in one step. The caller's rights apply
-- (RLS on profile_skills); names go through the shared catalog's
-- ensure_skills() (0104), which also limits their number and length.
create function public.save_my_skills(p_names text[]) returns void
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  select coalesce(array_agg(s.id), '{}') into v_ids from public.ensure_skills(p_names) s;
  delete from public.profile_skills where profile_id = v_uid and skill_id <> all (v_ids);
  insert into public.profile_skills (profile_id, skill_id)
  select v_uid, x from unnest(v_ids) x
  on conflict do nothing;
end $$;
revoke all on function public.save_my_skills(text[]) from public, anon;
grant execute on function public.save_my_skills(text[]) to authenticated;

create table public.resume_agent_usage (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  day         date not null,
  files       int not null default 0,
  turns       int not null default 0,
  primary key (profile_id, day)
);
alter table public.resume_agent_usage enable row level security;
revoke all on public.resume_agent_usage from public, anon, authenticated;

-- Takes one step from today's allowance (Tashkent day): 5 files, 60 steps.
-- False = used up, nothing taken.
create function public.resume_agent_take(p_profile uuid, p_file boolean) returns boolean
language plpgsql security definer set search_path = pg_catalog as $$
declare v_ok boolean;
begin
  insert into public.resume_agent_usage as u (profile_id, day, files, turns)
  values (p_profile, (now() at time zone 'Asia/Tashkent')::date, p_file::int, 1)
  on conflict (profile_id, day) do update
     set files = u.files + p_file::int, turns = u.turns + 1
   where u.turns < 60 and (not p_file or u.files < 5)
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.resume_agent_take(uuid, boolean) from public, anon, authenticated;
grant execute on function public.resume_agent_take(uuid, boolean) to service_role;
