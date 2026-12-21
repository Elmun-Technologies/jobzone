-- Run with existing admin access in a private SQL session. Only reads rows.
-- A wording match is a review hint, never authorization to change the rate.
-- No raw adverts, phone numbers or contact links in the report.
with open_imports as (
  select j.id, j.salary_period, j.salary_min, j.salary_max, j.currency
    from public.jobs j
   where j.status = 'open' and j.source_name is not null
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > now())
), candidate_posts as (
  select j.*, p.id as post_id, cardinality(p.job_ids) as role_count,
         public.import_lower(p.raw_text) as original
    from public.imported_posts p
    cross join lateral unnest(p.job_ids) as job_ref(id)
    join open_imports j on j.id = job_ref.id
   where p.status = 'imported'
)
select id as job_id, post_id, role_count, salary_period, salary_min, salary_max, currency
  from candidate_posts
 where (salary_period is distinct from 'day'
        and original ~ '(kuniga|kunlik|кунига|кунлик|дневная ставка|(за|в) (рабочий )?день|daily (pay|rate|wage)|per day|/ *(day|kun|кун|день))')
    or (salary_period = 'day'
        and original ~ '(oyiga|oylik|ойига|ойлик|в месяц|за месяц|per month|monthly|/ *(month|oy|ой|мес))')
 order by role_count, job_id, post_id;
