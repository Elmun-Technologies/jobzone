-- ---------------------------------------------------------------------------
-- 0157_admin_calendar_money.sql
-- The admin statistics by calendar, and the money.
--
--   * Every reader of 0153 takes any two dates (Tashkent days, both included)
--     instead of "the last N days".
--   * admin_overview: what the platform holds (résumés, vacancies, companies,
--     people) and what was added in the period; the companies' lines of work;
--     the sources the vacancies came from.
--   * admin_calendar: one month, day by day.
--   * admin_money: what came in, for what, through which gateway, from whom
--     and from which traffic source.
--
-- Money is counted once. Real money is a gateway payment
-- (payment_transactions, minus what was cancelled after being performed) or a
-- top-up an admin entered by hand. What a company then buys from its Hamyon is
-- not new money: it is reported apart, as services used.
--
-- To say which source a paying customer came from, a new account remembers the
-- source of the visit it was made in (`account_sources`: "telegram", never the
-- visit itself). Only with the visitor's consent, as for the visits.
-- ---------------------------------------------------------------------------

drop function public.admin_traffic(int, text);
drop function public.admin_job_interest(int, text, uuid, int, int);
drop function public.admin_job_insight(uuid, int);
drop function public.admin_seekers(int, int, int);
drop function public.admin_employers(int, int, int);
drop function public._insight_from(int, int);

create function public._insight_at(p_day date) returns timestamptz
language sql stable set search_path = pg_catalog as $$
  select p_day::timestamp at time zone 'Asia/Tashkent';
$$;
create function public._insight_check(p_from date, p_to date) returns void
language plpgsql immutable set search_path = pg_catalog as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then
    raise exception 'bad_range';
  end if;
end $$;
revoke all on function public._insight_at(date), public._insight_check(date, date) from public, anon, authenticated;

create function public.admin_traffic(p_from date, p_to date, p_source text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
  v_prev timestamptz := public._insight_at(p_from - (p_to - p_from + 1));
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with v as materialized (
      select * from public.site_visits
       where started_at >= v_from and started_at < v_to and (p_source is null or source = p_source)
    ), before as (
      select source, count(*) n from public.site_visits
       where started_at >= v_prev and started_at < v_from
         and (p_source is null or source = p_source)
       group by source
    ), did as materialized (
      select e.visit_id,
             bool_or(e.kind = 'job_open') as opened,
             bool_or(e.kind in ('phone_click', 'telegram_click')) as contacted,
             bool_or(e.kind = 'application') as applied,
             bool_or(e.kind = 'signup') as signed_up,
             bool_or(e.kind = 'resume_saved') as resume,
             bool_or(e.kind = 'vacancy_posted') as posted
        from public.site_events e join v on v.id = e.visit_id
       group by e.visit_id
    ), row_ as materialized (
      select v.*, coalesce(d.opened, false) opened, coalesce(d.contacted, false) contacted,
             coalesce(d.applied, false) applied, coalesce(d.signed_up, false) signed_up,
             coalesce(d.resume, false) resume, coalesce(d.posted, false) posted
        from v left join did d on d.visit_id = v.id
    )
    select jsonb_build_object(
      'totals', (select jsonb_build_object(
          'visits', count(*), 'prev_visits', (select coalesce(sum(n), 0) from before),
          'pages', coalesce(sum(pages), 0),
          'opened', count(*) filter (where opened),
          'contacted', count(*) filter (where contacted),
          'applied', count(*) filter (where applied),
          'signed_up', count(*) filter (where signed_up),
          'resume', count(*) filter (where resume),
          'posted', count(*) filter (where posted),
          'one_page', count(*) filter (where pages = 1 and not contacted and not applied)) from row_),
      'since', (select min(started_at) from public.site_visits),
      'daily', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(x.n, 0)) order by g.d)
                  from generate_series(p_from, p_to, interval '1 day') g(d)
                  left join (select (started_at at time zone 'Asia/Tashkent')::date dd, count(*) n from v group by 1) x
                    on x.dd = g.d::date),
      'sources', (select coalesce(jsonb_agg(to_jsonb(s) order by s.visits desc, s.source), '[]') from (
          select r.source, min(r.source_group) as "group", count(*) visits,
                 coalesce((select b.n from before b where b.source = r.source), 0) prev_visits,
                 count(*) filter (where opened) opened, count(*) filter (where contacted) contacted,
                 count(*) filter (where applied) applied, count(*) filter (where signed_up) signed_up,
                 count(*) filter (where posted) posted
            from row_ r group by r.source) s),
      'hosts', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc, k), '[]')
          from (select referrer_host k, count(*) n from v where referrer_host is not null group by 1 order by 2 desc limit 15) x),
      'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc, k), '[]')
          from (select concat_ws(' · ', campaign, medium) k, count(*) n from v
                 where campaign is not null or medium is not null group by 1 order by 2 desc limit 15) x),
      'landings', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc, k), '[]')
          from (select landing k, count(*) n from v group by 1 order by 2 desc limit 15) x),
      'devices', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc), '[]')
          from (select device k, count(*) n from v group by 1) x),
      'locales', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc), '[]')
          from (select locale k, count(*) n from v group by 1) x),
      'hours', (select jsonb_agg(coalesce(n, 0) order by h) from generate_series(0, 23) h left join
          (select extract(hour from started_at at time zone 'Asia/Tashkent')::int hh, count(*) n from v group by 1) x on x.hh = h),
      'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'company', company, 'n', n) order by n desc, title), '[]')
          from (select j.id, j.title, c.name company, count(*) n
                  from public.site_events e join v on v.id = e.visit_id
                  join public.jobs j on j.id = e.job_id
                  left join public.companies c on c.id = j.company_id
                 where e.kind = 'job_open' group by j.id, j.title, c.name order by 4 desc limit 15) x)
    ));
end $$;

create function public.admin_job_interest(
  p_from date, p_to date, p_sort text default 'views', p_category uuid default null,
  p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with seen as materialized (
      select job_id, sum(views) total, sum(views) filter (where day between p_from and p_to) recent
        from public.job_view_days group by job_id
    ), taps as materialized (
      select job_id, count(*) n from public.site_events
       where kind in ('phone_click', 'telegram_click') and at >= v_from and at < v_to and job_id is not null group by job_id
    ), apps as materialized (
      select job_id, count(*) n from public.applications where applied_at >= v_from and applied_at < v_to group by job_id
    ), saves as materialized (
      select job_id, count(*) n from public.bookmarks where created_at >= v_from and created_at < v_to group by job_id
    ), base as materialized (
      select j.id, j.title, j.city, j.region, j.category_id, cat.name category, c.name company,
             j.source_name is not null imported, j.posted_at,
             coalesce(s.total, 0)::int total_views, coalesce(s.recent, 0)::int views,
             coalesce(t.n, 0)::int contacts, coalesce(a.n, 0)::int applications, coalesce(b.n, 0)::int bookmarks,
             j.posted_at < now() - interval '3 days' and coalesce(s.total, 0) = 0 as unseen
        from public.jobs j
        left join public.companies c on c.id = j.company_id
        left join public.job_categories cat on cat.id = j.category_id
        left join seen s on s.job_id = j.id
        left join taps t on t.job_id = j.id
        left join apps a on a.job_id = j.id
        left join saves b on b.job_id = j.id
       where j.status = 'open' and j.blocked_at is null and (j.expires_at is null or j.expires_at > now())
    ), listed as (
      select * from base
       where (p_category is null or category_id = p_category)
         and case p_sort when 'unseen' then unseen when 'contacts' then contacts > 0
                         when 'applications' then applications > 0
                         when 'lost' then views >= 10 and contacts = 0 and applications = 0
                         else views > 0 end
    )
    select jsonb_build_object(
      'summary', (select jsonb_build_object(
          'open', count(*), 'viewed', count(*) filter (where views > 0),
          'unseen', count(*) filter (where unseen),
          'views', coalesce(sum(views), 0), 'contacts', coalesce(sum(contacts), 0),
          'applications', coalesce(sum(applications), 0), 'bookmarks', coalesce(sum(bookmarks), 0)) from base),
      'categories', (select coalesce(jsonb_agg(to_jsonb(x) order by x.views desc, x.open desc), '[]') from (
          select category_id id, coalesce(min(category), '') "name", count(*) open, sum(views) views,
                 round(sum(views)::numeric / count(*), 1) per_job, count(*) filter (where unseen) unseen,
                 sum(contacts) contacts, sum(applications) applications from base group by category_id) x),
      'regions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.views desc, x.open desc), '[]') from (
          select coalesce(region, '') "name", count(*) open, sum(views) views,
                 round(sum(views)::numeric / count(*), 1) per_job, count(*) filter (where unseen) unseen
            from base group by region) x),
      'total', (select count(*) from listed),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) - 'o' order by x.o), '[]') from (
          select l.*, row_number() over (order by
                   case when p_sort = 'contacts' then contacts when p_sort = 'applications' then applications
                        when p_sort = 'unseen' then 0 else views end desc,
                   case when p_sort = 'unseen' then posted_at end asc nulls last,
                   views desc, id) o
            from listed l order by o
           limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)) x)
    ));
end $$;

create function public.admin_job_insight(p_job uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    select jsonb_build_object(
      'id', j.id, 'title', j.title, 'status', j.status, 'company', c.name, 'category', cat.name,
      'city', j.city, 'posted_at', j.posted_at, 'expires_at', j.expires_at, 'source', j.source_name,
      'quality', public.listing_completeness(j),
      'missing', to_jsonb(array_remove(array[
          case when length(btrim(coalesce(j.description, ''))) < 60 then 'description' end,
          case when coalesce(j.salary_max, j.salary_min, 0) <= 0 then 'salary' end,
          case when j.category_id is null then 'category' end,
          case when j.lat is null or j.lng is null then 'map' end,
          case when j.source_name is not null and j.source_contact is null
                and not (j.show_phone_on_listing and j.contact_phone is not null) then 'contact' end], null)),
      'views_total', (select coalesce(sum(views), 0) from public.job_view_days where job_id = j.id),
      'daily', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(v.views, 0)) order by g.d)
          from generate_series(p_from, p_to, interval '1 day') g(d)
          left join public.job_view_days v on v.job_id = j.id and v.day = g.d::date),
      'events', (select coalesce(jsonb_object_agg(kind, n), '{}') from (
          select kind, count(*) n from public.site_events where job_id = j.id and at >= v_from and at < v_to group by kind) e),
      'bookmarks', (select count(*) from public.bookmarks b where b.job_id = j.id),
      'applications', (select coalesce(jsonb_object_agg(current_status, n), '{}') from (
          select current_status, count(*) n from public.applications where job_id = j.id group by 1) a),
      'sources', (select coalesce(jsonb_agg(jsonb_build_object('label', source, 'n', n) order by n desc, source), '[]') from (
          select v.source, count(*) n from public.site_events e join public.site_visits v on v.id = e.visit_id
           where e.job_id = j.id and e.kind = 'job_open' and e.at >= v_from and e.at < v_to group by 1) s))
      from public.jobs j
      left join public.companies c on c.id = j.company_id
      left join public.job_categories cat on cat.id = j.category_id
     where j.id = p_job);
end $$;

create function public.admin_seekers(
  p_from date, p_to date, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with people as materialized (
      select p.id, p.full_name, coalesce(p.desired_positions[1], p.headline) as position,
             coalesce(p.city, p.desired_region) as city, p.created_at, p.updated_at,
             public._resume_points(p) as points, p.desired_positions, p.desired_region
        from public.profiles p where p.role = 'job_seeker' and p.created_at >= v_from and p.created_at < v_to
    ), app as materialized (
      select a.applicant_id, count(distinct a.id) n, max(a.applied_at) last_at,
             bool_or(h.status in ('viewed', 'shortlisted', 'interview', 'offer', 'rejected', 'hired')) answered,
             bool_or(h.status = 'interview') interview, bool_or(h.status = 'hired') hired
        from public.applications a
        left join public.application_status_history h on h.application_id = a.id
       where a.applicant_id in (select id from people) group by 1
    )
    select jsonb_build_object(
      'funnel', (select jsonb_build_object(
          'registered', count(*), 'resume', count(*) filter (where points >= 4),
          'applied', count(a.applicant_id), 'answered', count(*) filter (where a.answered),
          'interview', count(*) filter (where a.interview), 'hired', count(*) filter (where a.hired))
          from people p left join app a on a.applicant_id = p.id),
      'points', (select jsonb_agg(coalesce(n, 0) order by g) from generate_series(0, 6) g
          left join (select points, count(*) n from people group by 1) x on x.points = g),
      'sign_in', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc), '[]') from (
          select coalesce(u.raw_app_meta_data->>'provider', 'email') k, count(*) n
            from people p join auth.users u on u.id = p.id group by 1) x),
      'regions', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc, k), '[]') from (
          select coalesce(desired_region, city) k, count(*) n from people
           where coalesce(desired_region, city, '') <> '' group by 1 order by 2 desc limit 14) x),
      -- What people look for next to how many open vacancies carry the word.
      'positions', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n, 'open',
            (select count(*) from public.jobs j where j.status = 'open' and j.blocked_at is null
               and strpos(lower(j.title), x.k) > 0)) order by n desc, k), '[]') from (
          select lower(btrim(d)) k, count(*) n from people, unnest(desired_positions) d
           where length(btrim(d)) >= 3 group by 1 order by 2 desc limit 15) x),
      'total', (select count(*) from people),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id), '[]') from (
          select p.id, p.full_name as name, p.position, p.city, p.created_at, p.points,
                 coalesce(a.n, 0) as applications, greatest(p.updated_at, a.last_at) as active_at
            from people p left join app a on a.applicant_id = p.id
           order by p.created_at desc, p.id
           limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)) x)
    ));
end $$;

create function public.admin_employers(
  p_from date, p_to date, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with co as materialized (
      select c.id, c.name, c.owner_id, c.created_at, c.is_verified, c.headquarters as city
        from public.companies c where c.owner_id is not null
    ), job as materialized (
      select j.company_id, count(*) n, count(*) filter (where j.status = 'open') open,
             max(j.created_at) last_at
        from public.jobs j join co on co.id = j.company_id group by 1
    ), view_ as materialized (
      select j.company_id, sum(v.views) n from public.job_view_days v
        join public.jobs j on j.id = v.job_id join co on co.id = j.company_id
       where v.day between p_from and p_to group by 1
    ), app as materialized (
      select j.company_id, a.id, a.applied_at,
             (select min(h.changed_at) from public.application_status_history h
               where h.application_id = a.id and h.status <> 'submitted') as answered_at,
             exists (select 1 from public.application_status_history h
               where h.application_id = a.id and h.status = 'hired') as hired
        from public.applications a join public.jobs j on j.id = a.job_id join co on co.id = j.company_id
    ), reply as materialized (
      select company_id, count(*) n, count(answered_at) answered, count(*) filter (where hired) hired,
             percentile_cont(0.5) within group (
               order by extract(epoch from answered_at - applied_at) / 3600) filter (where answered_at is not null) hours,
             min(answered_at) as first_answer
        from app where applied_at >= v_from and applied_at < v_to group by 1
    ), fresh as (
      select co.id from co where co.created_at >= v_from and co.created_at < v_to
    )
    select jsonb_build_object(
      'funnel', jsonb_build_object(
          'registered', (select count(*) from public.profiles where role = 'employer' and created_at >= v_from and created_at < v_to),
          'company', (select count(*) from fresh),
          'posted', (select count(*) from fresh join job on job.company_id = fresh.id),
          'applicants', (select count(distinct app.company_id) from fresh join app on app.company_id = fresh.id),
          'answered', (select count(distinct app.company_id) from fresh join app on app.company_id = fresh.id where app.answered_at is not null),
          'hired', (select count(distinct app.company_id) from fresh join app on app.company_id = fresh.id where app.hired)),
      'summary', jsonb_build_object(
          'companies', (select count(*) from co),
          'active', (select count(*) from job where open > 0),
          'silent', (select count(*) from reply where answered = 0),
          'own_jobs', (select coalesce(sum(open), 0) from job),
          'imported_jobs', (select count(*) from public.jobs where status = 'open' and source_name is not null),
          'applications', (select coalesce(sum(n), 0) from reply),
          'answered', (select coalesce(sum(answered), 0) from reply)),
      'total', (select count(*) from co),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) - 'o' order by x.o), '[]') from (
          select co.id, co.owner_id, co.name, co.city, co.created_at, co.is_verified as verified,
                 coalesce(job.n, 0) jobs, coalesce(job.open, 0) open, coalesce(view_.n, 0) views,
                 coalesce(reply.n, 0) applications, coalesce(reply.answered, 0) answered,
                 round(reply.hours::numeric, 1) hours, coalesce(reply.hired, 0) hired, job.last_at,
                 row_number() over (order by coalesce(reply.n, 0) desc, coalesce(job.open, 0) desc, co.created_at desc, co.id) o
            from co left join job on job.company_id = co.id left join view_ on view_.company_id = co.id
            left join reply on reply.company_id = co.id
           order by o limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)) x)
    ));
end $$;

-- ---------------------------------------------------------------------------
-- Where an account came from
-- ---------------------------------------------------------------------------
create table public.account_sources (
  profile_id    uuid primary key references public.profiles(id) on delete cascade,
  source        text not null,
  source_group  text not null,
  campaign      text,
  created_at    timestamptz not null default now()
);
create index account_sources_source_idx on public.account_sources (source);
alter table public.account_sources enable row level security;
revoke all on public.account_sources from public, anon, authenticated;

-- First source wins, and only for an account made in the last day: a later
-- visit of an old account says nothing about where it came from.
create function public.log_account_source(p_visit uuid, p_profile uuid) returns void
language sql security definer set search_path = pg_catalog as $$
  insert into public.account_sources (profile_id, source, source_group, campaign)
  select p.id, v.source, v.source_group, v.campaign
    from public.site_visits v, public.profiles p
   where v.id = p_visit and p.id = p_profile
     and p.created_at > now() - interval '1 day'
     and v.started_at < p.created_at + interval '1 hour'
  on conflict (profile_id) do nothing;
$$;
revoke all on function public.log_account_source(uuid, uuid) from public, anon, authenticated;
grant execute on function public.log_account_source(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Money, line by line
-- ---------------------------------------------------------------------------
-- cash: real money in (or back, negative). Otherwise a purchase from a Hamyon.
create function public._money_lines()
returns table (at timestamptz, cash boolean, service text, item text, provider text,
               amount numeric, payer uuid, company_id uuid, ref uuid)
language sql stable security definer set search_path = pg_catalog as $$
  with paid as (
    select pt.*, coalesce(w.company_id, po.company_id) as company,
           case when so.id is not null then 'subscription'
                when w.id is not null then 'topup'
                when po.product_code ~ '^(tier_|job_post|start)' then 'vacancy'
                else 'promotion' end as service,
           coalesce(so.plan_code, po.product_code) as item, so.user_id
      from public.payment_transactions pt
      left join public.wallet_transactions w on w.id = pt.order_id and w.kind = 'topup'
      left join public.promotion_orders po on po.id = pt.order_id
      left join public.subscription_orders so on so.id = pt.order_id
     where pt.perform_time > 0
  )
  select to_timestamp(p.perform_time / 1000.0), true, p.service, p.item, p.provider,
         p.amount_uzs, coalesce(p.user_id, c.owner_id), p.company, p.id
    from paid p left join public.companies c on c.id = p.company
  union all  -- given back after it was performed
  select to_timestamp(p.cancel_time / 1000.0), true, p.service, p.item, p.provider,
         -p.amount_uzs, coalesce(p.user_id, c.owner_id), p.company, p.id
    from paid p left join public.companies c on c.id = p.company
   where p.cancel_time > 0 and p.state = -2
  union all  -- a transfer or cash an admin entered
  select coalesce(w.completed_at, w.created_at), true, 'topup', null, 'manual',
         w.amount_uzs, c.owner_id, w.company_id, w.id
    from public.wallet_transactions w left join public.companies c on c.id = w.company_id
   where w.kind = 'topup' and w.status = 'completed'
     and not exists (select 1 from public.payment_transactions pt where pt.order_id = w.id and pt.perform_time > 0)
  union all  -- bought from the Hamyon
  select o.paid_at, false, case when o.product_code ~ '^(tier_|job_post|start)' then 'vacancy' else 'promotion' end,
         o.product_code, 'hamyon', coalesce(o.amount_uzs, 0), c.owner_id, o.company_id, o.id
    from public.promotion_orders o left join public.companies c on c.id = o.company_id
   where o.status = 'paid' and o.paid_at is not null and coalesce(o.amount_uzs, 0) > 0
     and not exists (select 1 from public.payment_transactions pt where pt.order_id = o.id and pt.perform_time > 0)
  union all
  select o.paid_at, false, 'subscription', o.plan_code, 'hamyon', o.amount_uzs, o.user_id,
         (select c.id from public.companies c where c.owner_id = o.user_id order by c.created_at limit 1), o.id
    from public.subscription_orders o
   where o.status = 'paid' and o.paid_at is not null and o.external_ref = 'wallet'
  union all
  select o.created_at, false, 'ai_interviews', o.size::text, 'hamyon', o.amount_uzs, o.buyer_id, o.company_id, o.id
    from public.screening_pack_orders o;
$$;
revoke all on function public._money_lines() from public, anon, authenticated;

create function public.admin_money(p_from date, p_to date, p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
  v_prev timestamptz := public._insight_at(p_from - (p_to - p_from + 1));
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with every as materialized (select * from public._money_lines() where at >= v_prev and at < v_to),
    l as materialized (
      select e.*, coalesce(s.source, '') as source,
             coalesce(c.name, p.full_name) as payer_name
        from every e
        left join public.account_sources s on s.profile_id = e.payer
        left join public.companies c on c.id = e.company_id
        left join public.profiles p on p.id = e.payer
       where e.at >= v_from
    ), cash as (select * from l where cash)
    select jsonb_build_object(
      'totals', jsonb_build_object(
        'cash', (select coalesce(sum(amount), 0) from cash),
        'prev', (select coalesce(sum(amount), 0) from every where cash and at < v_from),
        'refunds', (select coalesce(-sum(amount), 0) from cash where amount < 0),
        'payments', (select count(*) from cash where amount > 0),
        'payers', (select count(distinct coalesce(payer, company_id)) from cash where amount > 0),
        'used', (select coalesce(sum(amount), 0) from l where not cash),
        'balance', (select coalesce(sum(amount_uzs), 0) from public.wallet_transactions where status = 'completed'),
        'bonus', (select coalesce(sum(amount_uzs), 0) from public.wallet_transactions
                   where status = 'completed' and kind = 'bonus' and completed_at >= v_from and completed_at < v_to)),
      'daily', (select jsonb_agg(jsonb_build_object('d', g.d::date, 'n', coalesce(x.n, 0)) order by g.d)
                  from generate_series(p_from, p_to, interval '1 day') g(d)
                  left join (select (at at time zone 'Asia/Tashkent')::date as dd, sum(amount) n from cash group by 1) x
                    on x.dd = g.d::date),
      'services', (select coalesce(jsonb_agg(to_jsonb(x) order by x.cash desc, x.used desc), '[]') from (
          select service, coalesce(sum(amount) filter (where cash), 0) cash,
                 coalesce(sum(amount) filter (where not cash), 0) used,
                 count(*) filter (where amount > 0) n from l group by service) x),
      'providers', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n) order by n desc), '[]') from (
          select provider k, sum(amount) n from cash group by 1) x),
      'sources', (select coalesce(jsonb_agg(to_jsonb(x) order by x.amount desc, x.source), '[]') from (
          select source, sum(amount) amount, count(distinct payer) payers from cash group by source) x),
      'payers', (select coalesce(jsonb_agg(to_jsonb(x) order by x.amount desc), '[]') from (
          select payer id, min(payer_name) "name", sum(amount) amount, count(*) filter (where amount > 0) n,
                 max(at) last_at, min(source) source
            from cash group by payer, coalesce(payer, company_id) order by sum(amount) desc limit 15) x),
      'total', (select count(*) from l),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc, x.ref), '[]') from (
          select at, cash, service, item, provider, amount, payer, payer_name "name", source, ref
            from l order by at desc, ref limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)) x)
    ));
end $$;

-- ---------------------------------------------------------------------------
-- The platform as a whole
-- ---------------------------------------------------------------------------
create function public.admin_overview(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_from);
  v_to   timestamptz := public._insight_at(p_to + 1);
  v_prev timestamptz := public._insight_at(p_from - (p_to - p_from + 1));
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  perform public._insight_check(p_from, p_to);
  return (
    with seeker as materialized (
      select p.created_at, public._resume_points(p) points from public.profiles p where p.role = 'job_seeker'
    ), job as materialized (
      select j.id, j.company_id, j.category_id, j.created_at, j.source_name, j.status,
             j.status = 'open' and j.blocked_at is null and (j.expires_at is null or j.expires_at > now()) as open
        from public.jobs j where j.status <> 'draft'
    ), line as materialized (  -- a company's line of work: the trade it hires for most
      select company_id, mode() within group (order by category_id) category_id,
             count(*) filter (where open) open from job where category_id is not null group by company_id
    )
    select jsonb_build_object(
      -- [now, added in the period, added in the one before]
      'seekers', (select jsonb_build_array(count(*), count(*) filter (where created_at >= v_from and created_at < v_to),
                          count(*) filter (where created_at >= v_prev and created_at < v_from)) from seeker),
      'resumes', (select jsonb_build_array(count(*) filter (where points >= 3),
                          count(*) filter (where points >= 3 and created_at >= v_from and created_at < v_to),
                          count(*) filter (where points >= 3 and created_at >= v_prev and created_at < v_from)) from seeker),
      'resumes_ready', (select count(*) from seeker where points >= 5),
      'employers', (select jsonb_build_array(count(*), count(*) filter (where created_at >= v_from and created_at < v_to),
                          count(*) filter (where created_at >= v_prev and created_at < v_from))
                      from public.profiles where role = 'employer'),
      'companies', (select jsonb_build_array(count(*), count(*) filter (where created_at >= v_from and created_at < v_to),
                          count(*) filter (where created_at >= v_prev and created_at < v_from))
                      from public.companies where not import_is_source),
      'companies_owned', (select count(*) from public.companies where owner_id is not null),
      'jobs', (select jsonb_build_array(count(*) filter (where open), count(*) filter (where created_at >= v_from and created_at < v_to),
                          count(*) filter (where created_at >= v_prev and created_at < v_from)) from job),
      'jobs_total', (select count(*) from job),
      'jobs_own', (select count(*) from job where open and source_name is null),
      'applications', (select jsonb_build_array(count(*), count(*) filter (where applied_at >= v_from and applied_at < v_to),
                          count(*) filter (where applied_at >= v_prev and applied_at < v_from)) from public.applications),
      'hired', (select count(distinct application_id) from public.application_status_history
                 where status = 'hired' and changed_at >= v_from and changed_at < v_to),
      'sectors', (select coalesce(jsonb_agg(to_jsonb(x) order by x.companies desc, x."name"), '[]') from (
          select cat.name "name", count(*) companies, sum(l.open) jobs
            from line l join public.job_categories cat on cat.id = l.category_id
            join public.companies c on c.id = l.company_id and not c.import_is_source
           group by cat.name) x),
      'unsorted', (select count(*) from public.companies c where not c.import_is_source
                     and not exists (select 1 from line l where l.company_id = c.id)),
      'feeds', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'n', n, 'open', o) order by n desc, k), '[]') from (
          select coalesce(source_name, '') k, count(*) filter (where created_at >= v_from and created_at < v_to) n,
                 count(*) filter (where open) o
            from job group by 1 having count(*) filter (where created_at >= v_from and created_at < v_to) > 0
           order by 2 desc limit 25) x)
    ));
end $$;

-- A month, day by day. A day still to come is not in it.
create function public.admin_calendar(p_month date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_first date := date_trunc('month', p_month)::date;
  v_last  date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date,
                        (now() at time zone 'Asia/Tashkent')::date);
  v_from timestamptz := public._insight_at(v_first);
  v_to   timestamptz := public._insight_at(v_last + 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_month is null then raise exception 'bad_range'; end if;
  return (
    with n as (
      select 'visits' k, started_at at from public.site_visits where started_at >= v_from and started_at < v_to
      union all select 'signups', created_at from public.profiles where created_at >= v_from and created_at < v_to
      union all select 'jobs', created_at from public.jobs where status <> 'draft' and created_at >= v_from and created_at < v_to
      union all select 'applications', applied_at from public.applications where applied_at >= v_from and applied_at < v_to
    ), d as (
      select (at at time zone 'Asia/Tashkent')::date as day, count(*) filter (where k = 'visits') visits,
             count(*) filter (where k = 'signups') signups, count(*) filter (where k = 'jobs') jobs,
             count(*) filter (where k = 'applications') applications
        from n group by 1
    ), m as (
      select (at at time zone 'Asia/Tashkent')::date as day, sum(amount) cash
        from public._money_lines() where cash and at >= v_from and at < v_to group by 1
    )
    select coalesce(jsonb_agg(jsonb_build_object('d', g.d::date, 'visits', coalesce(d.visits, 0),
             'signups', coalesce(d.signups, 0), 'jobs', coalesce(d.jobs, 0),
             'applications', coalesce(d.applications, 0), 'cash', coalesce(m.cash, 0)) order by g.d), '[]')
      from generate_series(v_first, v_last, interval '1 day') g(d)
      left join d on d.day = g.d::date left join m on m.day = g.d::date);
end $$;

-- A list leaving the panel as a file is written down like any other look.
create function public.admin_log_export(p_report text, p_from date, p_to date) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if p_report !~ '^[a-z]{3,20}$' then raise exception 'bad_report'; end if;
  perform public.admin_audit('export', 'report', p_report, jsonb_build_object('from', p_from, 'to', p_to));
end $$;

do $do$
declare f text;
begin
  foreach f in array array[
    'admin_traffic(date,date,text)', 'admin_job_interest(date,date,text,uuid,int,int)',
    'admin_job_insight(uuid,date,date)', 'admin_seekers(date,date,int,int)', 'admin_employers(date,date,int,int)',
    'admin_money(date,date,int,int)', 'admin_overview(date,date)', 'admin_calendar(date)',
    'admin_log_export(text,date,date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $do$;
