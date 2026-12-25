-- 0154: skills saved by their owner, and the agent's daily allowance.
do $$
declare
  a uuid := tests.user('resume-a@test.uz');
  b uuid := tests.user('resume-b@test.uz');
  names text[];
  i int;
begin
  perform tests.login(b);
  perform public.save_my_skills('{Kassa}');
  perform tests.login(a);
  perform public.save_my_skills('{Kassa,1C, kassa ,Ombor}');
  perform public.save_my_skills('{1C,Excel}');
  perform tests.superuser();
  select array_agg(s.name order by s.name) into names
    from public.profile_skills ps join public.skills s on s.id = ps.skill_id where ps.profile_id = a;
  assert names = '{1C,Excel}', format('replaced: %s', names);
  assert (select count(*) from public.profile_skills where profile_id = b) = 1, 'another person''s skills changed';

  perform tests.anon();
  perform tests.fails('select public.save_my_skills(''{x}'')', 'permission denied');
  perform tests.login(a);
  perform tests.fails(format('select public.resume_agent_take(%L, false)', a), 'permission denied');
  perform tests.fails('select * from public.resume_agent_usage', 'permission denied');

  perform tests.superuser();
  for i in 1..5 loop assert public.resume_agent_take(a, true), 'file allowance'; end loop;
  assert not public.resume_agent_take(a, true), 'a sixth file';
  for i in 6..60 loop assert public.resume_agent_take(a, false), format('step %s', i); end loop;
  assert not public.resume_agent_take(a, false), 'a 61st step';
  assert public.resume_agent_take(b, true), 'allowances are per person';
end $$;
