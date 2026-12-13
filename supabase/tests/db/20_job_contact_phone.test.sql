-- 0121: jobs.contact_phone is not readable from the table by clients; the
-- feed shows it by the listing's rule, the owner reads it from my_jobs.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Koʻk Ombor');
  boss uuid := tests.owner_of(company);
  rival_co uuid := tests.employer('rival@test.uz', 'Qizil Ombor');
  rival uuid := tests.owner_of(rival_co);
  seeker uuid := tests.user('seeker@test.uz');
  shown uuid := tests.job(company, 'Payvandchi');   -- 5–7 mln
  hidden uuid := tests.job(company, 'Farrosh');
  draft uuid := tests.job(company, 'Omborchi', 'draft');
  col record;
begin
  perform tests.superuser();
  update public.jobs set contact_phone = '+998901112233', show_phone_on_listing = true
   where id in (shown, draft);
  update public.jobs set contact_phone = '+998907776655', show_phone_on_listing = false
   where id = hidden;

  -- ── Privileges: every jobs column but the phone, for both client roles ──
  for col in
    select a.attname from pg_attribute a
     where a.attrelid = 'public.jobs'::regclass and a.attnum > 0 and not a.attisdropped
  loop
    assert has_column_privilege('anon', 'public.jobs', col.attname, 'SELECT')
           = (col.attname <> 'contact_phone'),
      format('anon SELECT on jobs.%s is wrong (a new column needs `grant select (%s) on public.jobs to anon, authenticated`)',
             col.attname, col.attname);
    assert has_column_privilege('authenticated', 'public.jobs', col.attname, 'SELECT')
           = (col.attname <> 'contact_phone'),
      format('authenticated SELECT on jobs.%s is wrong (a new column needs a grant)', col.attname);
    assert exists (
      select 1 from pg_attribute m
       where m.attrelid = 'public.my_jobs'::regclass and m.attname = col.attname
         and not m.attisdropped),
      format('my_jobs lacks jobs.%s (drop and recreate the view)', col.attname);
  end loop;
  assert has_column_privilege('authenticated', 'public.jobs', 'contact_phone', 'INSERT')
     and has_column_privilege('authenticated', 'public.jobs', 'contact_phone', 'UPDATE'),
    'employers can no longer write their phone';

  -- ── The table: no phone for a guest, a seeker or the owner ─────────────
  perform tests.anon();
  perform tests.fails('select contact_phone from public.jobs', 'permission denied');
  perform tests.fails('select * from public.jobs', 'permission denied');
  assert tests.count(format('select id, title from public.jobs where id = %L', shown)) = 1,
    'a guest cannot read the other columns of an open vacancy';
  perform tests.login(seeker);
  perform tests.fails('select contact_phone from public.jobs', 'permission denied');
  perform tests.login(boss);
  perform tests.fails('select contact_phone from public.jobs', 'permission denied');

  -- ── The feed keeps its rule ────────────────────────────────────────────
  perform tests.anon();
  assert (select contact_phone from public.job_feed where id = shown) = '+998901112233',
    'the feed lost a phone the employer shows';
  assert (select contact_phone from public.job_feed where id = hidden) is null,
    'the feed shows a hidden phone';

  -- ── job_listing_phone() reveals no more than the feed ───────────────────
  assert public.job_listing_phone(shown) = '+998901112233', 'a shown phone is refused';
  assert public.job_listing_phone(hidden) is null, 'the function returns a hidden phone';
  assert public.job_listing_phone(draft) is null, 'the function returns a draft''s phone';
  perform tests.login(rival);
  assert public.job_listing_phone(hidden) is null, 'another employer reads a hidden phone';
  perform tests.login(boss);
  assert public.job_listing_phone(hidden) = '+998907776655', 'the owner cannot read their own phone';

  -- Early access hides it from a free seeker, as in the feed.
  perform tests.superuser();
  update public.platform_settings set value = jsonb_set(value, '{enabled}', 'true')
   where key = 'subscriptions';
  perform tests.login(seeker);
  assert (select contact_phone from public.job_feed where id = shown) is null,
    'the feed shows the phone during early access';
  assert public.job_listing_phone(shown) is null,
    'the function shows the phone during early access';
  perform tests.login(boss);
  assert public.job_listing_phone(shown) = '+998901112233',
    'the owner loses their phone during early access';

  -- ── my_jobs: the owner's own vacancies, phone included; nobody else's ──
  perform tests.login(boss);
  assert tests.count('select 1 from public.my_jobs') = 3, 'the owner does not see all their vacancies';
  assert (select contact_phone from public.my_jobs where id = hidden) = '+998907776655',
    'my_jobs lacks the owner''s phone';
  assert (select contact_phone from public.my_jobs where id = draft) = '+998901112233',
    'my_jobs lacks a draft''s phone';
  perform tests.login(rival);
  assert tests.count('select 1 from public.my_jobs') = 0, 'my_jobs shows another company''s vacancies';
  perform tests.login(seeker);
  assert tests.count('select 1 from public.my_jobs') = 0, 'my_jobs shows a seeker vacancies';
  perform tests.anon();
  perform tests.fails('select 1 from public.my_jobs', 'permission denied');
end $$;
