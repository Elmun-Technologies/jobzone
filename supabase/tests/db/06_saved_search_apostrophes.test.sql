-- Saved-search alerts treat every apostrophe variant as one character (0105),
-- the way both clients' keyword search does.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Maktab');
  seeker uuid := tests.user('seeker@test.uz');
  other uuid := tests.user('other@test.uz');
  loner uuid := tests.user('loner@test.uz');
  job uuid;
  n integer;
begin
  -- The vacancy is written the way the app's copy writes it (U+02BB).
  job := tests.job(company, 'Boshlangʻich sinf oʻqituvchisi');

  perform tests.superuser();
  insert into public.saved_searches (profile_id, name, keywords, last_alerted_at)
  values
    -- typed on a phone: ASCII apostrophe
    (seeker, 'Oʻqituvchi', 'o''qituvchi', now() - interval '1 hour'),
    -- autocorrected: a curly quote
    (other, 'Oʻqituvchi', 'o’qituvchi', now() - interval '1 hour'),
    -- an apostrophe and nothing else must not match every vacancy
    (loner, 'Belgi', '''', now() - interval '1 hour');

  n := public.run_saved_search_alerts();

  assert (select count(*) from public.notifications
           where recipient_id = seeker and type = 'job_match'
             and data->>'job_id' = job::text) = 1,
    'an ASCII-apostrophe search did not match a ʻ-spelled vacancy';
  assert (select count(*) from public.notifications
           where recipient_id = other and type = 'job_match'
             and data->>'job_id' = job::text) = 1,
    'a curly-quote search did not match a ʻ-spelled vacancy';
  assert (select count(*) from public.notifications
           where recipient_id = loner and type = 'job_match') = 0,
    'a lone apostrophe matched every vacancy';

  -- A plain literal underscore in a keyword is still escaped, not a wildcard.
  update public.saved_searches set last_alerted_at = now() - interval '1 hour';
  delete from public.notifications where type = 'job_match';
  insert into public.saved_searches (profile_id, name, keywords, last_alerted_at)
  values (loner, 'Pastki chiziq', 'Bosh_angʻich', now() - interval '1 hour');
  perform public.run_saved_search_alerts();
  assert (select count(*) from public.notifications
           where recipient_id = loner and type = 'job_match') = 0,
    'a typed underscore acted as a wildcard';
end $$;
