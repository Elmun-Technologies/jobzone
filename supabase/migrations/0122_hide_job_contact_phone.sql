-- 0122: the employer's phone leaves the jobs table's public read.
--
-- job_feed has redacted contact_phone since 0060 (hidden unless the employer
-- shows it) and, since 0109, during a premium vacancy's 48-hour early access
-- from a viewer without the entitlement. But the column itself stayed
-- readable on public.jobs: RLS lets everyone read an open vacancy's row, so
-- `select contact_phone from jobs` (one REST call with the public anon key)
-- returned every phone, early access or not. That made the window, the one
-- thing early access sells, trivial to step around.
--
-- 1. anon and authenticated lose SELECT on jobs.contact_phone. A column
--    privilege cannot be taken away while the table-wide one stands, so the
--    table-wide SELECT is replaced by a grant on every other column.
--    ⚠ A column added to jobs later is NOT readable by clients until a
--    migration grants it (`grant select (new_col) on public.jobs to anon,
--    authenticated;`). supabase/tests/db/21_job_contact_phone.test.sql fails
--    until it is, and also until my_jobs (below) has the column.
-- 2. job_feed reads the phone through job_listing_phone(job), a definer
--    function that applies the same rule itself, so calling it directly
--    reveals nothing the feed would not. The feed's columns are unchanged
--    in name, type and order (`create or replace view` is enough).
-- 3. my_jobs: every column of the caller's own vacancies, phone included,
--    for the employer's own lists and edit forms (both clients read it where
--    they used `select *` on jobs). A definer view gated on company
--    ownership, like my_applied_jobs / my_bookmarked_jobs (0092).
--
-- INSERT and UPDATE of contact_phone are untouched: employers still write it.
-- Service-role readers (edge functions, the admin panel) are unaffected.

-- ---------------------------------------------------------------------------
-- 1. Column privileges on jobs
-- ---------------------------------------------------------------------------
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
    into v_cols
    from pg_attribute a
   where a.attrelid = 'public.jobs'::regclass
     and a.attnum > 0
     and not a.attisdropped
     and a.attname <> 'contact_phone';
  execute 'revoke select on public.jobs from anon, authenticated';
  execute format('grant select (%s) on public.jobs to anon, authenticated', v_cols);
end $$;

-- ---------------------------------------------------------------------------
-- 2. The listing's phone, by the listing's rule
-- ---------------------------------------------------------------------------
-- Returns a vacancy's phone to its owner, and to anyone else only while the
-- vacancy is listed (open, not expired, neither it nor its company blocked),
-- the employer shows the phone, and no early-access window hides it from
-- this caller (0109; an imported vacancy has none, 0110).
create or replace function public.job_listing_phone(p_job uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select j.contact_phone
    from public.jobs j
    join public.companies c on c.id = j.company_id
   where j.id = p_job
     and (
       c.owner_id = auth.uid()
       or j.posted_by = auth.uid()
       or (
         j.show_phone_on_listing
         and j.status = 'open'
         and j.blocked_at is null
         and c.blocked_at is null
         and (j.expires_at is null or j.expires_at > now())
         and (
           j.source_name is not null
           or public.job_early_access_until(
                j.posted_at, j.salary_min, j.salary_max, j.currency,
                j.salary_period, j.company_id) is null
           or public.has_entitlement('early_access')
         )
       )
     );
$$;

revoke all on function public.job_listing_phone(uuid) from public;
grant execute on function public.job_listing_phone(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. job_feed: the phone through the function (0110's view otherwise)
-- ---------------------------------------------------------------------------
create or replace view public.job_feed
  with (security_invoker = true) as
  select
    j.id,
    j.company_id,
    j.posted_by,
    j.title,
    j.description,
    j.responsibilities,
    j.requirements,
    j.benefits,
    j.category_id,
    j.job_type,
    j.experience_level,
    j.working_model,
    j.location,
    j.country,
    j.city,
    j.lat,
    j.lng,
    j.salary_min,
    j.salary_max,
    j.currency,
    j.salary_period,
    j.skills_required,
    j.status,
    j.applicants_count,
    j.views_count,
    j.posted_at,
    j.expires_at,
    j.created_at,
    j.updated_at,
    j.boosted_until,
    j.boost_kind,
    j.payout_frequency,
    j.address_text,
    j.schedule_pattern,
    j.hours_per_day,
    j.night_shift,
    j.formalization,
    j.screening_questions,
    j.women_friendly,
    j.driver_licenses,
    j.languages,
    j.salary_gross,
    j.require_cover_letter,
    j.disability_friendly,
    j.allow_incomplete_resume,
    j.show_phone_on_listing,
    case
      when j.show_phone_on_listing
       and (ea.until is null
            or j.posted_by = auth.uid()
            or (select public.has_entitlement('early_access')))
      then public.job_listing_phone(j.id)
    end as contact_phone,
    j.publish_at,
    j.region,
    j.district,
    j.age_min,
    j.age_max,
    j.preferred_gender,
    j.start_availability,
    j.salary_display,
    j.education_required,
    j.work_hours,
    j.blocked_at,
    j.blocked_by,
    j.blocked_reason,
    (j.boosted_until is not null and j.boosted_until > now()) as boost_active,
    c.name        as company_name,
    c.logo_url    as company_logo_url,
    c.is_verified as company_is_verified,
    cat.name      as category_name,
    ea.until      as early_access_until,
    j.source_name,
    j.source_url,
    j.source_contact
  from public.jobs j
  join public.companies c on c.id = j.company_id
  left join public.job_categories cat on cat.id = j.category_id
  cross join lateral (
    select case
             when j.source_name is null
              and (select public.subscriptions_enabled())
             then public.job_early_access_until(
                    j.posted_at, j.salary_min, j.salary_max, j.currency,
                    j.salary_period, j.company_id)
           end as until
  ) ea
  where (j.expires_at is null or j.expires_at > now())
    and j.blocked_at is null
    and c.blocked_at is null;

-- ---------------------------------------------------------------------------
-- 4. my_jobs: the owner's own vacancies, every column
-- ---------------------------------------------------------------------------
-- `j.*` is expanded when the view is made: a column added to jobs later
-- needs `drop view public.my_jobs; create view …` again (the db test checks).
create view public.my_jobs as
  select j.*
    from public.jobs j
   where exists (
     select 1 from public.companies c
      where c.id = j.company_id and c.owner_id = auth.uid()
   );

revoke all on public.my_jobs from anon, public;
grant select on public.my_jobs to authenticated;
