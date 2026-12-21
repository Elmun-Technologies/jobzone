alter table public.course_completions drop constraint course_completions_course_check,
 add constraint course_completions_course_check check(course in ('spreadsheet','safety','service','shift','privacy'));

create or replace function public.complete_lesson(p_course text,p_answer integer)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null then raise exception 'auth_required'; end if;
 if not coalesce(case p_course when 'spreadsheet' then p_answer=2 when 'safety' then p_answer=1 when 'service' then p_answer=3
    when 'shift' then p_answer=2 when 'privacy' then p_answer=1 end,false) then return false; end if;
 insert into public.course_completions(profile_id,course) values(auth.uid(),p_course) on conflict do nothing;
 return true;
end $$;
revoke all on function public.complete_lesson(text,integer) from public,anon;
grant execute on function public.complete_lesson(text,integer) to authenticated;
