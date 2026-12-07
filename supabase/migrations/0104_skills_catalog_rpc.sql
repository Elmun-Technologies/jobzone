-- 0104_skills_catalog_rpc.sql
--
-- Saving skills broke for everyone but the first person to name a skill.
--
-- `skills` is a shared catalog (0001): any signed-in user may INSERT, nobody
-- may UPDATE. The app saves a skill with `upsert … on conflict (name)`, which
-- Postgres runs as INSERT … ON CONFLICT DO UPDATE — and the UPDATE half is
-- checked against the (absent) update policy. So the moment a second person
-- typed a skill that already existed ("Payvandchi"), the whole save failed
-- with "new row violates row-level security policy". (Reproduced on a real
-- Postgres by supabase/tests/db/05_profile_skills.)
--
-- The open INSERT policy also let any account write any text, of any length,
-- into a catalog every client reads.
--
-- Now: ensure_skills(names) is the one way in. It trims, drops blanks,
-- refuses names longer than 60 characters, reuses an existing row whatever
-- its letter case, adds the missing ones, and returns the ids in order. Direct
-- inserts from the API are closed.

drop policy if exists "skills insert by authenticated" on public.skills;

-- One row per name whatever its case. Rows that differ only in case (made
-- through the old open insert) fold into the oldest-id one first, carrying
-- their profile and job links over.
create temporary table _skill_dupes as
  select s.id as dupe, k.keep
    from public.skills s
    join (
      select lower(name) as key, (array_agg(id order by id))[1] as keep
        from public.skills
       group by lower(name)
      having count(*) > 1
    ) k on lower(s.name) = k.key
   where s.id <> k.keep;

insert into public.profile_skills (profile_id, skill_id)
  select ps.profile_id, d.keep
    from public.profile_skills ps join _skill_dupes d on d.dupe = ps.skill_id
  on conflict do nothing;
insert into public.job_skills (job_id, skill_id)
  select js.job_id, d.keep
    from public.job_skills js join _skill_dupes d on d.dupe = js.skill_id
  on conflict do nothing;
delete from public.skills s using _skill_dupes d where s.id = d.dupe;
drop table _skill_dupes;

create unique index if not exists skills_name_lower_key
  on public.skills (lower(name));

create or replace function public.ensure_skills(p_names text[])
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_name text;
  v_id uuid;
  v_seen text[] := '{}';
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;
  if coalesce(array_length(p_names, 1), 0) > 50 then
    raise exception using errcode = '22023', message = 'too_many_skills';
  end if;

  foreach v_name in array coalesce(p_names, '{}') loop
    v_name := regexp_replace(btrim(coalesce(v_name, '')), '\s+', ' ', 'g');
    continue when v_name = '' or lower(v_name) = any (v_seen);
    if char_length(v_name) > 60 then
      raise exception using errcode = '22023', message = 'skill_name_too_long';
    end if;
    v_seen := v_seen || lower(v_name);

    select s.id into v_id from public.skills s where lower(s.name) = lower(v_name);
    if v_id is null then
      insert into public.skills (name) values (v_name)
      on conflict do nothing
      returning skills.id into v_id;
      if v_id is null then  -- lost a race with another insert of the same name
        select s.id into v_id from public.skills s where lower(s.name) = lower(v_name);
      end if;
    end if;

    id := v_id;
    select s.name into name from public.skills s where s.id = v_id;
    return next;
    v_id := null;
  end loop;
end;
$$;

revoke all on function public.ensure_skills(text[]) from public, anon;
grant execute on function public.ensure_skills(text[]) to authenticated;
