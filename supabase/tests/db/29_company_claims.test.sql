-- Exercise the import pipeline itself so a source label cannot accidentally
-- become a claimable employer. Each post is a distinct vacancy.
create function tests.claim_fixture(src uuid, seq int, employer text)
returns uuid language plpgsql as $$
declare
  post uuid;
begin
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
  values (src, seq::text, 'https://t.me/claims_test/' || seq, md5('claim' || seq), 'Operator ' || seq)
  returning id into post;
  return public.import_vacancy(post, jsonb_build_object(
    'title', 'Operator ' || seq, 'company_name', employer, 'city', 'Toshkent',
    'contact_phone', '+99890111220' || seq, 'salary_min', 4000000));
end $$;

do $$
declare
  candidate uuid := tests.user('candidate-claim@test.uz');
  rival uuid := tests.user('rival-claim@test.uz');
  variant_applicant uuid := tests.user('variant-claim@test.uz');
  reviewer uuid := tests.user('reviewer-claim@test.uz');
  visitor uuid := tests.user('visitor-claim@test.uz');
  src uuid;
  vacancy uuid;
  original uuid;
  variant uuid;
  same_label uuid;
  original_slug text;
  original_created_at timestamptz;
  second_company uuid;
  fallback uuid;
  blocked uuid;
  unrelated uuid;
  cancelled uuid;
  rejected uuid;
  accepted uuid;
  competing uuid;
  self_claim uuid;
  blocked_claim uuid;
  new_job uuid;
  api_role text;
  contact constant text := 'hr@navbahor.example';
  proof constant text := 'https://navbahor.example/team';
  review_basis constant text := 'Confirmed with the listed director';
  rejection constant text := 'Please provide a public company reference';
begin
  perform tests.login(reviewer, admin => true);
  src := public.admin_upsert_import_source(null, 'telegram', 'claims_test', 'Claims bulletin');
  perform tests.superuser();
  vacancy := tests.claim_fixture(src, 1, 'OOO «Nav Bahor»');
  select c.id, c.slug, c.created_at into strict original, original_slug, original_created_at
    from public.companies c join public.jobs j on j.company_id = c.id where j.id = vacancy;
  new_job := tests.claim_fixture(src, 2, 'QX');
  select company_id into strict second_company from public.jobs where id = new_job;
  new_job := tests.claim_fixture(src, 3, null);
  select company_id into strict fallback from public.jobs where id = new_job;
  new_job := tests.claim_fixture(src, 4, 'Atlas Motors');
  select company_id into strict blocked from public.jobs where id = new_job;
  new_job := tests.claim_fixture(src, 6, 'Nav Bahor LLC');
  select company_id into strict variant from public.jobs where id = new_job;
  assert variant <> original, 'fixture needs two different legacy import keys';

  new_job := tests.claim_fixture(src, 7, 'Claims bulletin');
  select company_id into strict same_label from public.jobs where id=new_job;
  assert same_label <> fallback, 'source label and real employer shared an identity';
  new_job := tests.claim_fixture(src, 8, null);
  assert (select company_id = fallback from public.jobs where id=new_job),
    'another unnamed job went to a similarly named company';
  assert (select rowsecurity from pg_tables
           where schemaname = 'public' and tablename = 'company_claims'), 'claims table lacks RLS';
  foreach api_role in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(api_role, 'public.company_claims', 'SELECT,INSERT,UPDATE,DELETE'),
      'claims must be accessed via RPC only by ' || api_role;
  end loop;
  perform tests.anon();
  assert public.is_company_claimable(same_label), 'named employer incorrectly suppressed';
  assert public.is_company_claimable(original), 'missing public claim action';
  assert not public.is_company_claimable(fallback), 'channel label offered as an employer';
  perform tests.fails('select * from public.my_company_claims()', 'permission denied');
  perform tests.fails('select * from public.find_claim_companies(''Nav Bahor'')', 'permission denied');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', contact, proof), 'permission denied');

  -- Blocking after submission must also protect a company at review time.
  perform tests.login(visitor);
  blocked_claim := public.request_company_claim(blocked, 'Manager', contact, proof);
  perform tests.login(reviewer, admin => true);
  perform public.admin_set_company_blocked(blocked, true, 'Holding claim during moderation');
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    blocked_claim, review_basis), 'company_unavailable');
  perform tests.login(visitor);
  perform public.cancel_company_claim(blocked_claim);

  perform tests.login(candidate);
  assert not public.is_company_claimable(blocked), 'blocked company offered for claiming';
  assert not exists (select from public.find_claim_companies('Atlas Motors'));
  assert not exists (select from public.find_claim_companies(null, fallback));
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    blocked, 'HR', contact, proof), 'company_unavailable');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    fallback, 'HR', contact, proof), 'company_unavailable');
  assert exists (select from public.find_claim_companies('MCHJ NAV-BAHOR')
                  where id = original and exact_match and claimable), 'legal form or spacing mismatch';
  assert exists (select from public.find_claim_companies('Nav Bahor LLC')
                  where id = original and exact_match), 'trailing legal form mismatch';
  assert public.claim_name_key('ҚЎҚОН МЧЖ') = public.claim_name_key('қўқон'), 'Cyrillic normalization';
  assert exists (select from public.find_claim_companies(null, original)
                  where id = original and exact_match and claimable);
  assert exists (select from public.find_claim_companies('bah')
                  where id = original and not exact_match), 'missing partial match';
  assert not exists (select from public.find_claim_companies('na') where id = original);
  assert exists (select from public.find_claim_companies('qx')
                  where id = second_company and exact_match), 'short exact names must match';

  -- Similar names are allowed, but neither creation nor rename can bypass an exact match.
  perform tests.fails($q$insert into public.companies (name, slug, owner_id)
    values ('Nav-Bahor', 'claim-copy', auth.uid())$q$, 'company_claim_required');
  perform tests.login(visitor);
  insert into public.companies (name, slug, owner_id)
    values ('Nav Bahor Logistics', 'claim-logistics', auth.uid()) returning id into unrelated;
  assert not exists (select from public.find_claim_companies(null, unrelated));
  perform tests.fails(format('update public.companies set name = %L where id = %L',
    'NAVBAHOR', unrelated), 'company_claim_required');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', contact, proof), 'already_employer');

  perform tests.login(candidate);
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, ' A ', contact, proof), 'invalid_claim');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', '    x   ', proof), 'invalid_claim');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', contact, '  x  '), 'invalid_claim');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', contact, repeat('a', 1501)), 'invalid_claim');
  cancelled := public.request_company_claim(original, 'HR', contact, proof);
  assert exists (select from public.my_company_claims() where id = cancelled and status = 'pending');
  assert (select role = 'job_seeker' from public.profiles where id = candidate);
  assert tests.owner_of(original) is null, 'request auto-approved';
  update public.companies set owner_id = auth.uid() where id = original;
  assert tests.owner_of(original) is null, 'direct self-assignment allowed';
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    original, 'HR', contact, proof), 'claim_pending');
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    second_company, 'HR', contact, proof), 'claim_pending');
  perform tests.fails($q$insert into public.companies (name, slug, owner_id)
    values ('Another identity', 'claim-pending', auth.uid())$q$, 'claim_pending');
  perform tests.fails('select * from public.admin_company_claims()', 'forbidden');
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    cancelled, review_basis), 'forbidden');
  perform tests.login(rival);
  assert not exists (select from public.my_company_claims()), 'another applicant sees the claim';
  perform tests.fails(format('select public.cancel_company_claim(%L)', cancelled));
  perform tests.login(candidate);
  perform public.cancel_company_claim(cancelled);
  assert exists (select from public.my_company_claims() where id = cancelled and status = 'cancelled');
  perform tests.login(reviewer, admin => true);
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    cancelled, review_basis), 'claim_not_pending');
  self_claim := public.request_company_claim(second_company, 'Director', contact, proof);
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    self_claim, review_basis), 'self_review');
  perform public.cancel_company_claim(self_claim);

  -- Rejection returns its reason to the original applicant, who may reapply.
  perform tests.login(candidate);
  rejected := public.request_company_claim(original, ' HR ', ' ' || contact || ' ', ' ' || proof || ' ');
  perform tests.login(reviewer, admin => true);
  assert exists (select from public.admin_company_claims() q
                  where q.id = rejected and q.applicant_id = candidate
                    and q.position_title = 'HR' and q.contact = 'hr@navbahor.example'
                    and q.evidence = proof and q.status = 'pending'), 'review queue lost evidence';
  perform tests.fails(format('select public.review_company_claim(%L, false, %L)',
    rejected, '  bad  '), 'invalid_review');
  perform public.review_company_claim(rejected, false, rejection);
  assert exists (select from public.admin_audit_log
                  where action = 'company_claim.rejected' and actor_id = reviewer
                    and target_id = rejected::text), 'missing rejection audit';
  perform tests.login(rival);
  assert not exists (select from public.my_company_claims() where id = rejected);
  perform tests.login(candidate);
  assert exists (select from public.my_company_claims()
                  where id = rejected and status = 'rejected' and reason = rejection
                    and reviewed_at is not null), 'rejection not explained';
  assert (select count(*) from public.notifications where recipient_id = candidate
           and type = 'system' and data->>'company_claim_id' = rejected::text
           and data->>'status' = 'rejected') = 1, 'missing or duplicate rejection notification';
  assert tests.owner_of(original) is null;
  accepted := public.request_company_claim(original, 'HR', contact, proof);
  perform tests.login(rival);
  competing := public.request_company_claim(original, 'Director', 'boss@example.test', proof);
  perform tests.login(variant_applicant);
  perform public.request_company_claim(variant, 'Director', 'info@example.test', proof);

  perform tests.login(reviewer, admin => true);
  assert (select count(*) from public.admin_company_claims() where company_id = original) = 2;
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    accepted, repeat('a', 1001)), 'invalid_review');
  perform public.review_company_claim(accepted, true, review_basis);
  assert exists (select from public.admin_audit_log
                  where action = 'company_claim.approved' and actor_id = reviewer
                    and target_id = accepted::text), 'missing approval audit';
  assert not exists (select from public.admin_audit_log
                      where target_id in (rejected::text, accepted::text)
                        and (strpos(meta::text, review_basis) > 0 or strpos(meta::text, rejection) > 0
                          or strpos(meta::text, contact) > 0 or strpos(meta::text, proof) > 0)),
    'audit metadata includes confidential verification details';
  assert exists (select from public.admin_company_claims('approved') where id = accepted
                  and reviewed_by = reviewer and review_note = review_basis and reviewed_at is not null);
  perform tests.fails(format('select public.review_company_claim(%L, true, %L)',
    competing, review_basis), 'claim_not_pending');
  perform tests.login(rival);
  assert exists (select from public.my_company_claims() where id = competing
                  and status = 'superseded' and reason is null);
  assert not exists (select from public.my_company_claims() where id = accepted);
  assert (select role = 'job_seeker' from public.profiles where id = rival);
  assert not public.is_company_claimable(original);
  assert not public.is_company_claimable(variant), 'an equivalent imported name is still claimable';
  assert exists (select from public.find_claim_companies(null, variant) where not claimable);
  perform tests.fails(format('select public.request_company_claim(%L, %L, %L, %L)',
    variant, 'HR', contact, proof), 'company_unavailable');
  assert exists (select from public.find_claim_companies('navbahor')
                  where id = original and exact_match and not claimable);
  perform tests.fails($q$insert into public.companies (name, slug, owner_id)
    values ('Nav Bahor', 'claim-owned', auth.uid())$q$, 'company_already_owned');

  perform tests.login(candidate);
  assert exists (select from public.my_company_claims()
                  where id = accepted and status = 'approved' and reason is null),
    'private approval notes must stay in the admin queue';
  assert (select count(*) from public.notifications where recipient_id = candidate
           and type = 'system' and data->>'company_claim_id' = accepted::text
           and data->>'status' = 'approved') = 1, 'missing or duplicate approval notification';
  assert not exists (select from public.notifications n where recipient_id = candidate
                      and (strpos(to_jsonb(n)::text, review_basis) > 0
                        or strpos(to_jsonb(n)::text, rejection) > 0
                        or strpos(to_jsonb(n)::text, contact) > 0
                        or strpos(to_jsonb(n)::text, proof) > 0)), 'private claim data in push payload';
  assert (select role = 'employer' and onboarding_complete from public.profiles where id = candidate);
  assert exists (select from public.companies where id = original and owner_id = candidate
                  and slug = original_slug and created_at = original_created_at
                  and ownership_confirmed_at is not null and not is_verified and verified_at is null),
    'approval replaced the company or granted the legal badge';
  assert exists (select from public.my_jobs where id = vacancy and company_id = original
                  and source_url = 'https://t.me/claims_test/1' and status = 'open'),
    'approval lost the imported vacancy or its provenance';
  insert into public.jobs (company_id, posted_by, title, city, status)
    values (original, auth.uid(), 'Administrator', 'Toshkent', 'open') returning id into new_job;
  perform tests.anon();
  assert not public.is_company_claimable(original);
  assert exists (select from public.job_feed where id = new_job
                  and company_id = original and source_url is null), 'new native job not visible';
  perform tests.superuser();
  assert exists (select from public.company_claims where company_id=variant and status='superseded');
  assert tests.claim_fixture(src, 5, 'Nav Bahor') is null,
    'an import after approval impersonated the employer';
  assert not exists (select from public.companies
                      where import_key = public.import_company_key('Nav Bahor') and id <> original),
    'an import after approval recreated an ownerless company';
end $$;
