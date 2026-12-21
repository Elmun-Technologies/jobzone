-- Private evidence of a short lesson and quiz. No professional credential
-- or public profile entry is issued automatically.
create table public.course_completions(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles on delete cascade,
 course text not null check(course in ('spreadsheet','safety','service')),
 completed_at timestamptz not null default now(),unique(profile_id,course)
);
alter table public.course_completions enable row level security;
revoke all on public.course_completions from public,anon,authenticated;
grant select on public.course_completions to authenticated;
create policy own_learning on public.course_completions for select to authenticated using(profile_id=auth.uid());

create function public.complete_lesson(p_course text,p_answer integer)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null then raise exception 'auth_required'; end if;
 if not coalesce(case p_course when 'spreadsheet' then p_answer=2 when 'safety' then p_answer=1 when 'service' then p_answer=3 end,false) then return false; end if;
 insert into public.course_completions(profile_id,course) values(auth.uid(),p_course) on conflict do nothing;
 return true;
end $$;
revoke all on function public.complete_lesson(text,integer) from public,anon;
grant execute on function public.complete_lesson(text,integer) to authenticated;
