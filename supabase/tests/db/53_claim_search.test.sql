-- 0156: the owner's own spelling finds the profile in any script.
do $$
declare u uuid := tests.user('claim-search@test.uz'); a uuid; b uuid; found_ uuid[];
begin
  perform tests.superuser();
  insert into public.companies (name, slug, import_key) values ('«ДИЁР» клиникаси', 'diyor-c', public.import_company_key('«ДИЁР» клиникаси')) returning id into a;
  insert into public.companies (name, slug, import_key) values ('Diyor klinikasi', 'diyor-l', public.import_company_key('Diyor klinikasi')) returning id into b;
  perform tests.login(u);
  select array_agg(id) into found_ from public.find_claim_companies('diyor');
  assert a = any (found_) and b = any (found_), format('latin finds both: %s', found_);
  select array_agg(id) into found_ from public.find_claim_companies('Диёр клиникаси');
  assert a = any (found_) and b = any (found_), format('cyrillic finds both: %s', found_);
  assert not (select exact_match from public.find_claim_companies('diyor') where id = a), 'a suggestion is not an exact match';
  assert (select count(*) from public.find_claim_companies('di')) = 0, 'two letters are not a search';
  perform tests.anon();
  perform tests.fails('select * from public.find_claim_companies(''diyor'')', 'permission denied');
end $$;
