-- Automatic scam flags for vacancies.
--
-- Blue-collar job boards draw a known set of frauds: an "employer" who wants
-- money from the applicant first (registration, documents, uniform, a visa),
-- easy jobs abroad with a guaranteed visa, crypto / network-marketing schemes,
-- an employer who keeps the worker's passport, and pay far above anything the
-- work could earn. None of these needs AI to spot in the text.
--
-- job_scam_signals() reads a vacancy and returns the signals it finds (codes
-- below). When a vacancy is open and has any, a trigger files a report in the
-- existing moderation queue (content_reports, 0071/0094) with no reporter,
-- reason 'scam' and details 'auto: <codes>'. The admin panel shows it under
-- Reports as an automatic check. Nothing is blocked: a moderator decides, as
-- for a report from a person, so a false positive costs one dismissal.
--
-- Each signal set is filed once per vacancy: the same edit after a dismissal
-- is not reported again; a new signal is. Filing can never fail a post.
--
-- Signal codes:
--   upfront_fee       money asked of the applicant (registration, documents,
--                     uniform, visa, training), a deposit
--   abroad_guarantee  work abroad with a guarantee / easy visa / no language
--   pyramid_crypto    crypto, forex, network marketing, "passive income"
--   passport_hold     the employer keeps the worker's passport
--   easy_money        "easy money", "no investment", earning without work
--   salary_outlier    above 50 mln soʻm or 5 000 USD a month (any period
--                     scaled to a month)
--
-- The text is matched in Uzbek (Latin and Cyrillic), Russian and English.
-- Apostrophes are dropped first (ʻ ʼ ' ‘ ’ all spell oʻ/gʻ/tutuq), so
-- "to'lov", "toʻlov" and "tolov" read the same. Case is folded with an
-- explicit Cyrillic table: lower() and ~* only fold ASCII under the C locale.

create or replace function public.job_scam_signals(
  p_text     text,
  p_salary   numeric,
  p_currency text,
  p_period   text
) returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  t text;
  monthly numeric;
  out text[] := '{}';
begin
  t := translate(
    lower(coalesce(p_text, '')),
    'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯЎҚҒҲ',
    'абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ'
  );
  t := regexp_replace(t, '[''‘’ʻʼ`´]', '', 'g');
  t := regexp_replace(t, '\s+', ' ', 'g');

  -- `[^ ]*` rather than `\w*`: under the C locale \w does not match Cyrillic.
  -- The phrases are the applicant paying, not the employer paying for
  -- training or uniform, which is a benefit ("оплата обучения").
  if t ~ ('oldindan (tolov|pul)|tolaysiz|tolashingiz (kerak|shart)|garov puli'
      || '|(royxatdan otish|hujjat[^ ]*|rasmiylashtirish) uchun (tolov|pul)'
      || '|олдиндан (тўлов|пул)|тўлайсиз|тўлашингиз (керак|шарт)'
      || '|предоплат|вступительн[^ ]* взнос|взнос[^ ]* за|залог за'
      || '|(нужно|необходимо|надо|требуется) (о|за)?платить|вы оплачиваете|платите за'
      || '|upfront (fee|payment)|registration fee|security deposit'
      || '|you (must|need to|will) pay|fee for (training|documents|visa|uniform|registration)') then
    out := array_append(out, 'upfront_fee');
  end if;

  if t ~ '(chet el|xorij|за границ|за рубеж|зарубеж|abroad|overseas)'
     and t ~ ('kafolat|garant|гарант|guarantee|100 ?%'
      || '|tez viza|vizasiz|tilsiz|til bilmasdan|без (знания )?язык|no language') then
    out := array_append(out, 'abroad_guarantee');
  end if;

  if t ~ ('kripto|крипт|crypto|bitcoin|биткоин|forex|форекс'
      || '|tarmoq[^ ]* marketing|сетев[^ ]* маркетинг|network marketing|(^|[^a-z])mlm([^a-z]|$)|млм'
      || '|passiv daromad|пассивн[^ ]* доход|passive income') then
    out := array_append(out, 'pyramid_crypto');
  end if;

  -- Handing a passport over for the paperwork is normal; the employer
  -- keeping it is not.
  if t ~ ('(pasport|паспорт|passport)[^ ]*( [^ ]+){0,3} '
      || '(qoldir|olib qoy|ushlab qol|оставл|оставит|забира|hold|keep|surrender)') then
    out := array_append(out, 'passport_hold');
  end if;

  if t ~ ('oson pul|tez pul|ishlamasdan|sarmoyasiz'
      || '|лёгки[^ ]* деньг|легки[^ ]* деньг|быстр[^ ]* заработ|без вложений'
      || '|easy money|no investment|without working') then
    out := array_append(out, 'easy_money');
  end if;

  if p_salary is not null and p_salary > 0 then
    monthly := p_salary * case coalesce(p_period, 'month')
      when 'hour' then 208
      when 'day'  then 26
      when 'year' then 1.0 / 12
      else 1
    end;
    if (upper(coalesce(p_currency, '')) = 'UZS' and monthly > 50000000)
       or (upper(coalesce(p_currency, '')) = 'USD' and monthly > 5000) then
      out := array_append(out, 'salary_outlier');
    end if;
  end if;

  return out;
end;
$$;

revoke all on function public.job_scam_signals(text, numeric, text, text)
  from public, anon, authenticated;

-- Files the report. The details string is the dedupe key: one report per
-- vacancy per signal set, whatever its status.
create or replace function public.flag_scam_job()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_signals text[];
  v_details text;
begin
  if new.status is distinct from 'open' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status = 'open'
     and (new.title, new.description, new.responsibilities, new.requirements,
          new.benefits, new.salary_min, new.salary_max, new.currency,
          new.salary_period)
         is not distinct from
         (old.title, old.description, old.responsibilities, old.requirements,
          old.benefits, old.salary_min, old.salary_max, old.currency,
          old.salary_period) then
    return new;
  end if;

  begin
    v_signals := public.job_scam_signals(
      concat_ws(' ', new.title, new.description, new.responsibilities,
                new.requirements, new.benefits),
      greatest(coalesce(new.salary_min, 0), coalesce(new.salary_max, 0)),
      new.currency,
      new.salary_period
    );
    if cardinality(v_signals) = 0 then
      return new;
    end if;
    v_details := 'auto: ' || array_to_string(v_signals, ', ');
    if not exists (
      select 1 from public.content_reports
       where target_type = 'job'
         and target_id = new.id
         and reporter_id is null
         and details = v_details
    ) then
      insert into public.content_reports
        (reporter_id, target_type, target_id, reason, details)
      values (null, 'job', new.id, 'scam', v_details);
    end if;
  exception when others then
    -- A moderation hint must never cost an employer their post.
    raise warning 'flag_scam_job(%): %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.flag_scam_job() from public, anon, authenticated;

drop trigger if exists trg_flag_scam_job on public.jobs;
create trigger trg_flag_scam_job
  after insert or update on public.jobs
  for each row execute function public.flag_scam_job();

-- The vacancies already open get the same check once.
insert into public.content_reports (reporter_id, target_type, target_id, reason, details)
select null, 'job', s.id, 'scam', 'auto: ' || array_to_string(s.signals, ', ')
  from (
    select j.id,
           public.job_scam_signals(
             concat_ws(' ', j.title, j.description, j.responsibilities,
                       j.requirements, j.benefits),
             greatest(coalesce(j.salary_min, 0), coalesce(j.salary_max, 0)),
             j.currency,
             j.salary_period
           ) as signals
      from public.jobs j
     where j.status = 'open'
  ) s
 where cardinality(s.signals) > 0
   and not exists (
     select 1 from public.content_reports cr
      where cr.target_type = 'job'
        and cr.target_id = s.id
        and cr.reporter_id is null
        and cr.details = 'auto: ' || array_to_string(s.signals, ', ')
   );
