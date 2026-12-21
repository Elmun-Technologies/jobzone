do $$
declare learner uuid:=tests.user('learn@unit.test'); rival uuid:=tests.user('other@unit.test');
begin
perform tests.login(learner);
assert not public.complete_lesson('safety',3);
assert not exists(select from public.course_completions);
assert public.complete_lesson('safety',1);
assert public.complete_lesson('safety',1);
assert (select count(*) from public.course_completions)=1;
assert not public.complete_lesson('shift',1);
assert public.complete_lesson('shift',2);
assert not public.complete_lesson('privacy',3);
assert public.complete_lesson('privacy',1);
assert (select count(*) from public.course_completions)=3;
perform tests.login(rival);
assert not exists(select from public.course_completions);
perform tests.fails(format('insert into public.course_completions(profile_id,course)values(%L,%L)',rival,'service'),'permission denied');
perform tests.anon();
perform tests.fails($q$select public.complete_lesson('safety',1)$q$,'permission denied');
end $$;
