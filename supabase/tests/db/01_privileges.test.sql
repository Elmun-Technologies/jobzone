-- Clients can never grant themselves privileges (product invariant 5).

do $$
declare
  seeker uuid := tests.user('seeker@test.uz');
  other  uuid := tests.user('other@test.uz');
  company uuid := tests.employer('boss@test.uz');
  boss uuid := tests.owner_of(company);
  job uuid := tests.job(company);
begin
  -- Every public table has row-level security on.
  assert not exists (
    select 1 from pg_tables where schemaname = 'public' and not rowsecurity
  ), 'a public table has RLS off';

  -- Every security-definer function pins its search_path.
  assert not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c
                        where c like 'search_path=%')
  ), 'a security-definer function has no pinned search_path';

  ---------------------------------------------------------------- profiles
  perform tests.login(seeker);
  -- Pinned silently or refused: either way the flag must not stick.
  begin
    update public.profiles set is_admin = true, role = 'admin' where id = seeker;
  exception when others then null;
  end;
  perform tests.superuser();
  assert not coalesce((select is_admin from public.profiles where id = seeker), false),
    'a user made themselves admin';

  perform tests.login(seeker);
  update public.profiles set worker_verified_at = now() where id = seeker;
  update public.profiles set suspended_at = null, suspended_reason = 'x' where id = seeker;
  perform tests.superuser();
  assert (select worker_verified_at from public.profiles where id = seeker) is null,
    'a worker verified themselves';

  -- Nobody reads another person's profile row (phone, email, birth date…).
  perform tests.login(other);
  assert tests.count(format('select 1 from public.profiles where id = %L', seeker)) = 0,
    'one user can read another user''s profile';
  perform tests.anon();
  assert tests.count('select 1 from public.profiles') = 0, 'anon can read profiles';

  -- auth.users stays out of reach of the API roles.
  perform tests.fails('select * from auth.users');

  -------------------------------------------------------------- companies
  perform tests.login(boss);
  update public.companies set is_verified = true, verified_at = now() where id = company;
  perform tests.superuser();
  assert not (select is_verified from public.companies where id = company),
    'an employer verified their own company';

  perform tests.login(other);
  update public.companies set name = 'Hijacked' where id = company;
  delete from public.companies where id = company;
  perform tests.superuser();
  assert (select name from public.companies where id = company) = 'Test Co',
    'a stranger changed someone else''s company';

  ------------------------------------------------------------------- jobs
  -- A boost is bought, never set.
  perform tests.login(boss);
  update public.jobs set boosted_until = now() + interval '30 days', boost_kind = 'top'
   where id = job;
  perform tests.superuser();
  assert (select boosted_until from public.jobs where id = job) is null,
    'an employer boosted their own job for free';

  -- A stranger cannot post under someone else's company or edit its jobs.
  perform tests.login(other);
  perform tests.fails(format(
    $q$insert into public.jobs (company_id, posted_by, title, status)
       values (%L, %L, 'Fake', 'open')$q$, company, other));
  update public.jobs set title = 'Scam' where id = job;
  perform tests.superuser();
  assert (select title from public.jobs where id = job) = 'Omborchi',
    'a stranger edited someone else''s job';

  ---------------------------------------------------------- notifications
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.notifications (recipient_id, type, title)
       values (%L, 'system', 'Phish')$q$, other));

  ------------------------------------------------------------------ wallet
  perform tests.login(boss);
  perform tests.fails(format(
    $q$insert into public.wallet_transactions (company_id, kind, amount_uzs, status)
       values (%L, 'topup', 1000000, 'completed')$q$, company));
  perform tests.fails(format(
    $q$insert into public.wallet_transactions (company_id, kind, amount_uzs, status)
       values (%L, 'admin_credit', 1000000, 'pending')$q$, company));

  ------------------------------------------------------------------- admin
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$select public.admin_set_company_verification(%L, 'documents')$q$, company));
  perform tests.fails(format(
    $q$select public.admin_set_profile_admin(%L, true)$q$, seeker));
  perform tests.fails($q$select public.admin_set_setting('listing_payment', '{"required":true}')$q$);
  perform tests.fails($q$select public.admin_credit_wallet(gen_random_uuid(), 1000000, 'admin_credit', 'x')$q$);
  perform tests.superuser();
  assert not (select is_verified from public.companies where id = company),
    'a non-admin verified a company through the admin RPC';
end $$;
