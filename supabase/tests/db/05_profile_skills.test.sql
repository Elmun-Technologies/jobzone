-- The skills catalog is shared: two people naming the same skill both save
-- it, the catalog keeps one row per name, and nobody writes to it directly.

do $$
declare
  a uuid := tests.user('a@test.uz');
  b uuid := tests.user('b@test.uz');
  first_ids uuid[];
  second_ids uuid[];
begin
  -- A guest cannot add skills.
  perform tests.anon();
  perform tests.fails($q$select * from public.ensure_skills(array['Payvandchi'])$q$);

  -- The first person creates them, cleaned up and in order.
  perform tests.login(a);
  select array_agg(id) into first_ids
    from public.ensure_skills(array['  Payvandchi ', 'Haydovchi', '', 'payvandchi']);
  assert array_length(first_ids, 1) = 2,
    'blanks and a repeat in another case were not folded';
  assert (select name from public.skills where id = first_ids[1]) = 'Payvandchi',
    'the name was not trimmed';
  insert into public.profile_skills (profile_id, skill_id)
  select a, unnest(first_ids);

  -- The second person names the same skills (another case): same rows, and
  -- they can link them to their profile. This failed before 0104.
  perform tests.login(b);
  select array_agg(id) into second_ids
    from public.ensure_skills(array['PAYVANDCHI', 'Haydovchi']);
  assert second_ids = first_ids, 'the same skill got a second catalog row';
  insert into public.profile_skills (profile_id, skill_id)
  select b, unnest(second_ids);

  -- Nobody writes the catalog directly, or links a skill to someone else.
  perform tests.fails($q$insert into public.skills (name) values ('Spam')$q$);
  perform tests.fails(format(
    $q$insert into public.profile_skills (profile_id, skill_id) values (%L, %L)$q$,
    a, (select id from public.ensure_skills(array['Elektrik']))));
  perform tests.fails(
    format($q$select * from public.ensure_skills(array[%L])$q$, repeat('x', 61)),
    'skill_name_too_long');

  perform tests.superuser();
  assert (select count(*) from public.skills where lower(name) = 'payvandchi') = 1,
    'the catalog holds the same skill twice';
end $$;
