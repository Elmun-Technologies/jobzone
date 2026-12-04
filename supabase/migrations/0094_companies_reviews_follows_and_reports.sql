-- 0094_companies_reviews_follows_and_reports.sql
-- Hardens company sub-tables, company follows, company & worker reviews,
-- cross-employer worker reputation summaries, and content moderation reports:
--
--   1. `public.is_recruiter_of(uuid)` (0049) & `public.worker_reliability_summary`
--      (0019 / 0039 / 0061):
--      - 0039 defined `worker_reliability_summary` with `security_invoker = true`,
--        and 0061 tightened `worker_reviews` SELECT RLS to `(is_admin() or
--        auth.uid() = author_id or (auth.uid() = worker_id and hidden_at is null))`.
--        Together, Employer B querying `worker_reliability_summary` for an
--        applicant saw ZERO reviews written by Employer A, breaking cross-employer
--        worker reliability scores completely.
--      - Recreate `worker_reliability_summary` as a definer-owned view (revoked
--        from `anon`) that aggregates all non-hidden `worker_reviews` while
--        exposing rows only to admins, the worker themselves, or recruiters with
--        a real application relationship (`public.is_recruiter_of(worker_id)`).
--      - Lock down `EXECUTE` on `public.is_recruiter_of(uuid)` (revoke from
--        `public`/`anon`).
--
--   2. `public.worker_reviews` (0019 / 0061):
--      - `unique (worker_id, author_id, job_id)` allowed unlimited duplicate rows
--        when `job_id is null` (SQL `NULL != NULL`). Deduplicate and add a partial
--        unique index `worker_reviews_null_job_unique_idx` on
--        `(worker_id, author_id) where job_id is null`.
--      - Tighten write RLS to forbid self-reviews (`worker_id <> auth.uid()`) and,
--        when `job_id is not null`, require that exact `job_id` to belong to
--        `auth.uid()` AND have an application from `worker_id`.
--      - Cap `body` length (`<= 4000`, `NOT VALID` for existing rows).
--
--   3. `public.company_reviews` & `public.company_rating_summary`
--      (0005 / 0039 / 0061):
--      - Exclude moderated (`companies.blocked_at is not null`) companies from
--        public `company_reviews` reads and from `company_rating_summary`.
--      - Forbid company owners / job posters from self-reviewing their own
--        company or reviewing a blocked company.
--      - Add bounded text length checks (`NOT VALID`).
--
--   4. `public.company_gallery`, `public.company_people`, and
--      `public.company_follows` (0002 / 0062 / 0065):
--      - 0065 hid blocked companies on `public.companies` but left
--        `company_gallery` and `company_people` world-readable (`using (true)`).
--        Gate both on `c.blocked_at is null` (or owner / admin).
--      - Prevent creating new `company_follows` rows targeting blocked companies.
--
--   5. `public.content_reports` & `public.admin_resolve_report` (0071):
--      - Prevent reporters from forging `status`, `admin_note`, `resolved_at`,
--        or `resolved_by` on INSERT via both RLS `WITH CHECK` and a `BEFORE INSERT`
--        trigger (`trg_sanitize_content_report_insert`).
--      - Validate that `target_id` exists in `jobs` / `companies` /
--        `company_reviews` / `worker_reviews` (`23503` when missing).
--      - Deduplicate and enforce at most one open report per
--        `(reporter_id, target_type, target_id)` via partial unique index
--        `content_reports_open_unique_idx` to stop moderation-queue flooding.
--      - Trim and bound `p_note` in `public.admin_resolve_report`.

-- ===========================================================================
-- 1. Recruiter helper lockdown + cross-employer worker_reliability_summary
-- ===========================================================================
create or replace function public.is_recruiter_of(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.applications a
    where a.applicant_id = p_profile_id
      and public.is_job_owner(a.job_id)
  );
$$;

revoke all on function public.is_recruiter_of(uuid) from public, anon;
grant execute on function public.is_recruiter_of(uuid) to authenticated, service_role;

drop view if exists public.worker_reliability_summary;
create view public.worker_reliability_summary as
select
  wr.worker_id,
  round(avg(wr.rating)::numeric, 2)      as avg_rating,
  round(avg(wr.reliability)::numeric, 2) as avg_reliability,
  count(*)                               as review_count,
  round(
    (coalesce(avg(wr.rating), 0) * 0.6
     + coalesce(avg(wr.reliability), avg(wr.rating), 0) * 0.4) * 20
  )::int                                 as reliability_score
from public.worker_reviews wr
where wr.hidden_at is null
  and (
    current_user in ('postgres', 'service_role')
    or public.is_admin()
    or auth.uid() = wr.worker_id
    or public.is_recruiter_of(wr.worker_id)
  )
group by wr.worker_id;

revoke all on public.worker_reliability_summary from public, anon;
grant select on public.worker_reliability_summary to authenticated, service_role;

-- ===========================================================================
-- 2. worker_reviews deduplication, partial unique index, and write RLS
-- ===========================================================================
delete from public.worker_reviews wr
using (
  select id
  from (
    select
      id,
      row_number() over (
        partition by worker_id, author_id
        order by updated_at desc, created_at desc, id desc
      ) as rn
    from public.worker_reviews
    where job_id is null
  ) ranked
  where ranked.rn > 1
) dup
where wr.id = dup.id;

create unique index if not exists worker_reviews_null_job_unique_idx
  on public.worker_reviews (worker_id, author_id)
  where job_id is null;

drop policy if exists "worker_reviews write by hiring employer" on public.worker_reviews;
create policy "worker_reviews write by hiring employer"
  on public.worker_reviews for all to authenticated
  using (author_id = auth.uid())
  with check (
    author_id = auth.uid()
    and worker_id <> auth.uid()
    and (
      case
        when job_id is not null then
          public.is_job_owner(job_id)
          and exists (
            select 1
            from public.applications a
            where a.job_id = worker_reviews.job_id
              and a.applicant_id = worker_reviews.worker_id
          )
        else
          public.is_recruiter_of(worker_id)
      end
    )
  );

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'worker_reviews_body_len_chk'
      and conrelid = 'public.worker_reviews'::regclass
  ) then
    alter table public.worker_reviews
      add constraint worker_reviews_body_len_chk
      check (body is null or char_length(body) <= 4000) not valid;
  end if;
end $$;

-- ===========================================================================
-- 3. company_reviews & company_rating_summary hardening
-- ===========================================================================
drop policy if exists "company_reviews readable by all" on public.company_reviews;
create policy "company_reviews readable by all"
  on public.company_reviews for select
  using (
    public.is_admin()
    or auth.uid() = author_id
    or (
      hidden_at is null
      and exists (
        select 1
        from public.companies c
        where c.id = company_reviews.company_id
          and c.blocked_at is null
      )
    )
  );

drop policy if exists "company_reviews write own" on public.company_reviews;
create policy "company_reviews write own"
  on public.company_reviews for all to authenticated
  using (auth.uid() = author_id)
  with check (
    auth.uid() = author_id
    and exists (
      select 1
      from public.companies c
      where c.id = company_reviews.company_id
        and c.blocked_at is null
        and c.owner_id is distinct from auth.uid()
    )
    and exists (
      select 1
      from public.applications a
      join public.jobs j on j.id = a.job_id
      where a.applicant_id = auth.uid()
        and j.company_id = company_reviews.company_id
        and j.posted_by is distinct from auth.uid()
    )
  );

create or replace view public.company_rating_summary
  with (security_invoker = true) as
  select
    cr.company_id,
    round(avg(cr.rating)::numeric, 2) as avg_rating,
    count(*)                          as review_count
  from public.company_reviews cr
  join public.companies c
    on c.id = cr.company_id
  where cr.hidden_at is null
    and c.blocked_at is null
  group by cr.company_id;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'company_reviews_text_len_chk'
      and conrelid = 'public.company_reviews'::regclass
  ) then
    alter table public.company_reviews
      add constraint company_reviews_text_len_chk
      check (
        (title is null or char_length(title) <= 200)
        and (job_title is null or char_length(job_title) <= 200)
        and (body is null or char_length(body) <= 4000)
        and (pros is null or char_length(pros) <= 2000)
        and (cons is null or char_length(cons) <= 2000)
      ) not valid;
  end if;
end $$;

-- ===========================================================================
-- 4. Blocked-company guards on company_gallery, company_people, company_follows
-- ===========================================================================
drop policy if exists "company_gallery readable by all" on public.company_gallery;
create policy "company_gallery readable by all"
  on public.company_gallery for select
  using (
    public.is_admin()
    or exists (
      select 1
      from public.companies c
      where c.id = company_gallery.company_id
        and (c.blocked_at is null or c.owner_id = auth.uid())
    )
  );

drop policy if exists "company_people readable by all" on public.company_people;
create policy "company_people readable by all"
  on public.company_people for select
  using (
    public.is_admin()
    or exists (
      select 1
      from public.companies c
      where c.id = company_people.company_id
        and (c.blocked_at is null or c.owner_id = auth.uid())
    )
  );

drop policy if exists "company_follows own" on public.company_follows;
create policy "company_follows own"
  on public.company_follows for all to authenticated
  using (auth.uid() = profile_id)
  with check (
    auth.uid() = profile_id
    and exists (
      select 1
      from public.companies c
      where c.id = company_follows.company_id
        and c.blocked_at is null
    )
  );

-- ===========================================================================
-- 5. content_reports anti-forgery, target validation, and duplicate guard
-- ===========================================================================
delete from public.content_reports cr
using (
  select id
  from (
    select
      id,
      row_number() over (
        partition by reporter_id, target_type, target_id
        order by created_at asc, id asc
      ) as rn
    from public.content_reports
    where status = 'open'
      and reporter_id is not null
  ) ranked
  where ranked.rn > 1
) dup
where cr.id = dup.id;

create unique index if not exists content_reports_open_unique_idx
  on public.content_reports (reporter_id, target_type, target_id)
  where status = 'open' and reporter_id is not null;

drop policy if exists "users file own reports" on public.content_reports;
create policy "users file own reports"
  on public.content_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'open'
    and admin_note is null
    and resolved_at is null
    and resolved_by is null
  );

create or replace function public.sanitize_content_report_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean := false;
begin
  if current_user not in ('postgres', 'service_role') and not public.is_admin() then
    new.status := 'open';
    new.admin_note := null;
    new.resolved_at := null;
    new.resolved_by := null;
  end if;

  new.details := nullif(btrim(new.details), '');

  case new.target_type
    when 'job' then
      select exists (select 1 from public.jobs where id = new.target_id)
        into v_exists;
    when 'company' then
      select exists (select 1 from public.companies where id = new.target_id)
        into v_exists;
    when 'review' then
      select (
        exists (select 1 from public.company_reviews where id = new.target_id)
        or exists (select 1 from public.worker_reviews where id = new.target_id)
      ) into v_exists;
    else
      v_exists := false;
  end case;

  if not v_exists then
    raise exception 'report target not found'
      using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke all on function public.sanitize_content_report_insert() from public, anon, authenticated;

drop trigger if exists trg_sanitize_content_report_insert on public.content_reports;
create trigger trg_sanitize_content_report_insert
  before insert on public.content_reports
  for each row execute function public.sanitize_content_report_insert();

create or replace function public.admin_resolve_report(
  p_report bigint,
  p_status text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(left(btrim(p_note), 1000), '');
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if p_status not in ('reviewed', 'dismissed', 'action_taken') then
    raise exception 'invalid status';
  end if;

  update public.content_reports
     set status      = p_status,
         admin_note  = coalesce(v_note, admin_note),
         resolved_by = auth.uid(),
         resolved_at = now()
   where id = p_report;
  if not found then
    raise exception 'report not found';
  end if;

  perform public.admin_audit(
    'report.' || p_status,
    'content_report',
    p_report::text,
    case
      when v_note is null then '{}'::jsonb
      else jsonb_build_object('note', v_note)
    end
  );
end;
$$;

revoke all on function public.admin_resolve_report(bigint, text, text) from public, anon;
grant execute on function public.admin_resolve_report(bigint, text, text) to authenticated;
