-- ---------------------------------------------------------------------------
-- 0163_import_daily_pay.sql
--
-- "Ish haqi 180 000 so'm" for a waiter is a day's pay, but the advert does not
-- say so, and the import listed it as a monthly salary (126 of 2,713 open
-- vacancies on 28 December). New adverts are settled in the import function
-- (settlePay in _shared/job-import.ts); this puts the listed ones right by the
-- same rule. Only imported vacancies, only so'm:
-- 1. 80 000-500 000 a month is a day's pay; "120-180" is in thousands.
-- 2. What is left below a possible wage (3 600-8 000 so'm, 2 500 that was
--    euros, pay per pupil) is an unknown pay, which is not listed (0162): closed,
--    and recorded in private.no_pay_closed like the rest.
--
-- Undo of 1 (2 is undone as in 0162):
--   update public.jobs j set salary_period = f.salary_period,
--          salary_min = f.salary_min, salary_max = f.salary_max
--     from private.daily_pay_fixed f where f.job_id = j.id;
-- ---------------------------------------------------------------------------

create table private.daily_pay_fixed (
  job_id        uuid primary key references public.jobs(id) on delete cascade,
  salary_period text,
  salary_min    numeric,
  salary_max    numeric
);
alter table private.daily_pay_fixed enable row level security;
revoke all on private.daily_pay_fixed from public, anon, authenticated;

create function private.settle_import_pay(out daily int, out closed int)
language plpgsql set search_path = pg_catalog as $$
begin
  -- An imported vacancy takes no applications, so closing one tells nobody.
  create temp table settle_pay on commit drop as
  select j.id, j.salary_period, j.salary_min, j.salary_max, s.scale,
         p.top * s.scale as top,
         -- NOT_A_DAY and A_MONTH in _shared/job-import.ts. Cyrillic word edges are
         -- spelled out: \m and \M follow the database's locale.
         public.import_lower(translate(concat_ws(' ', j.title, j.description, j.requirements), 'ʻʼ‘’`', ''''''''''''))
           ~ ('o''?quvchi|o''qituvchi|ustozi|ўқувчи|ўқитувчи|ученик|учител[ья]([^а-яё]|$)|преподавател|репетитор|съ[её]мк|'
           || 'stajyor|стаж[её]р|onlayn|online|онлайн|masofaviy|remote|удал[её]нн|rossiya|росси|'
           || '\$|usd|доллар|dollar|\meur|(^|[^а-яё])евро([^а-яё]|$)|\myevro\M(?! *(povar|oshpaz))|рубл|rubl|\msalary\M')
           as not_a_day,
         public.import_lower(translate(concat_ws(' ', j.title, j.description, j.requirements, o.raw), 'ʻʼ‘’`', ''''''''''''))
           ~ '(^|[^a-zа-яёўқғҳ])(oyiga|bir oyga|ойига|бир ойга|в месяц|за месяц|ежемесячно|monthly|per month)(?![a-zа-яёўқғҳ]| *[0-9]* *(marta|марта|раз))'
           as a_month
    from public.jobs j
    cross join lateral (select greatest(coalesce(j.salary_min, 0), coalesce(j.salary_max, 0)) as top) p
    cross join lateral (select case when p.top between 80 and 500 then 1000 else 1 end as scale) s
    -- The advert itself, when it describes this vacancy alone.
    left join lateral (
      select string_agg(i.raw_text, ' ') as raw from public.imported_posts i
       where i.job_ids = array[j.id]) o on true
   where j.source_name is not null and j.status in ('open', 'draft') and j.currency = 'UZS'
     and p.top > 0
     and ((coalesce(j.salary_period, 'month') = 'month' and p.top < 1000000)
          or (j.salary_period in ('day', 'shift') and p.top < 30000));

  insert into private.daily_pay_fixed (job_id, salary_period, salary_min, salary_max)
  select s.id, s.salary_period, s.salary_min, s.salary_max from settle_pay s
   where s.top between 80000 and 500000 and not s.not_a_day
     and (s.salary_period in ('day', 'shift') or not s.a_month)
  on conflict (job_id) do nothing;
  update public.jobs j
     set salary_period = case when s.salary_period = 'shift' then 'shift' else 'day' end,
         salary_min = j.salary_min * s.scale, salary_max = j.salary_max * s.scale
    from settle_pay s join private.daily_pay_fixed f on f.job_id = s.id
   where j.id = s.id;
  get diagnostics daily = row_count;

  with shut as (
    update public.jobs j set status = 'closed'
      from settle_pay s
     where j.id = s.id and j.status = 'open'
       and not exists (select 1 from private.daily_pay_fixed f where f.job_id = j.id)
    returning j.id
  )
  insert into private.no_pay_closed (job_id) select id from shut
  on conflict (job_id) do update set closed_at = excluded.closed_at;
  get diagnostics closed = row_count;
  drop table settle_pay;
end $$;
revoke all on function private.settle_import_pay() from public, anon, authenticated;

select private.settle_import_pay();
