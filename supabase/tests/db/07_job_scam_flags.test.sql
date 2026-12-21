-- Automatic scam flags (0106): job_scam_signals() reads a vacancy, and an open
-- vacancy with a signal files one report in the moderation queue.

do $$
declare
  s text[];
begin
  -- Each signal, in the languages the product is written in.
  s := public.job_scam_signals('Ishga joylash uchun oldindan toʻlov 200 000 soʻm', 0, 'UZS', 'month');
  assert s = array['upfront_fee'], format('uz upfront fee: %s', s);
  s := public.job_scam_signals('Ro''yxatdan o''tish uchun pul olinadi', 0, 'UZS', 'month');
  assert s = array['upfront_fee'], format('uz registration fee, ASCII apostrophes: %s', s);
  s := public.job_scam_signals('Олдиндан тўлов талаб қилинади', 0, 'UZS', 'month');
  assert s = array['upfront_fee'], format('uz cyrillic: %s', s);
  s := public.job_scam_signals('Для оформления НЕОБХОДИМО ОПЛАТИТЬ 300 000 сум', 0, 'UZS', 'month');
  assert s = array['upfront_fee'], format('ru, upper case: %s', s);
  s := public.job_scam_signals('Работа в Корее, за рубежом. Виза ГАРАНТИРОВАНА', 0, 'USD', 'month');
  assert s = array['abroad_guarantee'], format('ru abroad: %s', s);
  s := public.job_scam_signals('Chet elda ish, til bilmasdan', 0, 'USD', 'month');
  assert s = array['abroad_guarantee'], format('uz abroad: %s', s);
  s := public.job_scam_signals('Kripto loyihada passiv daromad', 0, 'UZS', 'month');
  assert s = array['pyramid_crypto'], format('crypto: %s', s);
  s := public.job_scam_signals('Сетевой маркетинг, без вложений', 0, 'UZS', 'month');
  assert s = array['pyramid_crypto', 'easy_money'], format('mlm + easy money: %s', s);
  s := public.job_scam_signals('Паспорт работника оставляем у себя на время контракта', 0, 'UZS', 'month');
  assert s = array['passport_hold'], format('passport: %s', s);
  s := public.job_scam_signals('Omborchi', 90000000, 'UZS', 'month');
  assert s = array['salary_outlier'], format('salary month: %s', s);
  s := public.job_scam_signals('Omborchi', 400, 'USD', 'day');
  assert s = array['salary_outlier'], format('salary per day scaled: %s', s);

  -- Ordinary vacancies stay quiet, including the phrasings that sit close to
  -- a signal: the employer paying for training, handing a passport over for
  -- the paperwork, a lawful job abroad, "залог успеха", a word containing mlm.
  assert cardinality(public.job_scam_signals(
    'Omborchi kerak. Ish haqi oʻz vaqtida. Oʻqish kompaniya hisobidan, forma beriladi.',
    7000000, 'UZS', 'month')) = 0, 'plain uz vacancy flagged';
  assert cardinality(public.job_scam_signals(
    'Оплата обучения за счёт компании. Ответственность — залог успеха. Документы: паспорт, ИНН.',
    9000000, 'UZS', 'month')) = 0, 'plain ru vacancy flagged';
  assert cardinality(public.job_scam_signals(
    'Chet elda ish, EPS-TOPIK dasturi orqali, til sertifikati talab qilinadi. Pasport nusxasi topshiriladi.',
    1800, 'USD', 'month')) = 0, 'lawful job abroad flagged';
  assert cardinality(public.job_scam_signals(
    'Warehouse worker, we pay for training. Html, mlmodel experience a plus.',
    40000, 'UZS', 'hour')) = 0, 'plain en vacancy flagged';
end $$;

do $$
declare
  company uuid := tests.employer('scam@test.uz', 'Tez Pul');
  owner uuid := tests.owner_of(company);
  clean uuid;
  bad uuid; first_report bigint; moderator uuid := tests.user('reviewer@test.uz');
  draft uuid;
  n integer;
begin
  clean := tests.job(company, 'Omborchi');
  assert (select count(*) from public.content_reports where target_id = clean) = 0,
    'a plain vacancy was reported';

  -- Posted the way the clients post: as the owner, with RLS on.
  perform tests.login(owner);
  insert into public.jobs (company_id, posted_by, title, description, status, city,
                           salary_min, salary_max, currency, category_id)
  values (company, owner, 'Kuryer', 'Ishga joylash uchun oldindan toʻlov kerak.',
          'open', 'Toshkent', 5000000, 7000000, 'UZS',
          (select id from public.job_categories order by sort_order limit 1))
  returning id into bad;
  perform tests.superuser();

  assert (select count(*) from public.content_reports
           where target_type = 'job' and target_id = bad and reporter_id is null
             and reason = 'scam' and status = 'open'
             and details = 'auto: upfront_fee') = 1,
    'a vacancy asking for a fee was not reported';
  assert (select blocked_at from public.jobs where id = bad) is null,
    'the flag blocked the vacancy; it must only report it';

  assert (select status from public.jobs where id=bad)='draft';
  select report_id into first_report from public.publication_reviews where job_id=bad;
  perform tests.anon();
  assert not exists(select from public.job_feed where id=bad);
  -- The owner cannot see the automatic report (only their own reports).
  perform tests.login(owner);
  n := tests.count($q$ select 1 from public.content_reports where reporter_id is null $q$);
  assert n = 0, 'an employer can read the automatic reports';

  perform tests.fails(format('select public.approve_job_revision(%s)',first_report),'admin only');
  assert exists(select from public.my_jobs where id=bad and review_token is not null);
  -- Edits supersede the previous report, even with the same signal.
  update public.jobs set city = 'Samarqand' where id = bad;
  update public.jobs set description = 'Oldindan toʻlov kerak, tez boshlaymiz.' where id = bad;
  perform tests.superuser();
  assert (select count(*) from public.content_reports where target_id = bad and status='open') = 1,
    'the same signals were reported twice';

  -- A rejected post with revised text requires a new review.
  update public.content_reports set status = 'dismissed' where target_id = bad;
  perform tests.login(owner);
  update public.jobs set title = 'Kuryer (piyoda)' where id = bad;
  perform tests.superuser();
  assert (select count(*) from public.content_reports where target_id = bad and status='open') = 1,
    'missing report for new revision';

  -- … but a new signal is a new report.
  perform tests.login(owner);
  update public.jobs set benefits = 'Kripto bonuslar' where id = bad;
  perform tests.superuser();
  assert (select count(*) from public.content_reports
           where target_id = bad and details = 'auto: upfront_fee, pyramid_crypto'
             and status = 'open') = 1,
    'a new signal was not reported';

  -- A draft is checked when it opens, not before.
  draft := tests.job(company, 'Kripto treyder', 'draft');
  assert (select count(*) from public.content_reports where target_id = draft) = 0,
    'a draft was reported';
  update public.jobs set status = 'open' where id = draft;
  assert (select count(*) from public.content_reports
           where target_id = draft and details = 'auto: pyramid_crypto') = 1,
    'a draft that opened was not checked';

  perform tests.login(moderator,true);
  perform tests.fails(format('select public.approve_job_revision(%s)',first_report),'review_unavailable');
  perform public.approve_job_revision((select report_id from public.pending_publications where id=bad));
  perform tests.anon();
  assert exists(select from public.job_feed where id=bad and status='open');
  perform tests.login(owner);
  update public.jobs set description='Oldindan pul bering' where id=bad;
  perform tests.superuser();
  assert (select status from public.jobs where id=bad)='draft';
  -- Clients cannot call the checker or the trigger function.
  perform tests.login(owner);
  perform tests.fails($q$ select public.job_scam_signals('x', 0, 'UZS', 'month') $q$,
                      'permission denied');
  perform tests.superuser();
end $$;
