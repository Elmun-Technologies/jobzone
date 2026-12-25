-- ---------------------------------------------------------------------------
-- 0153_admin_insights.sql
-- Where people come from and what they do, for the admin panel.
--
-- A visit is one arrival at the website from outside it: from a search
-- engine, an AI assistant, a messenger, an advert, or straight. It holds what
-- the browser says about the arrival (source, referring host, campaign, the
-- kind of page) and nothing about the person: no account, no IP address, no
-- device fingerprint, no search text. Its id is random and lives as long as
-- the tab. `site_events` says what happened during the visit, once per kind
-- and vacancy.
--
-- Only the website's server writes here (`log_site_visit`, `log_site_event`:
-- service role; it filters robots and caps the rate). Only admins read,
-- through the RPCs below, which re-check is_admin(). Visits are kept 400 days.
-- ---------------------------------------------------------------------------

create table public.site_visits (
  id              uuid primary key,
  started_at      timestamptz not null default now(),
  source          text not null check (source ~ '^[a-z0-9_]{2,40}$'),
  source_group    text not null check (source_group in
                    ('ai', 'search', 'social', 'messenger', 'own', 'referral', 'direct')),
  referrer_host   text check (char_length(referrer_host) <= 120),
  medium          text check (char_length(medium) <= 60),
  campaign        text check (char_length(campaign) <= 80),
  landing         text not null check (landing ~ '^[a-z_]{2,30}$'),
  landing_job_id  uuid references public.jobs(id) on delete set null,
  device          text not null check (device in ('mobile', 'tablet', 'desktop')),
  locale          text not null check (locale in ('uz', 'ru', 'en')),
  pages           int not null default 1 check (pages >= 1)
);
create index site_visits_started_idx on public.site_visits (started_at);
create index site_visits_source_idx on public.site_visits (source, started_at);

create table public.site_events (
  id        bigint generated always as identity primary key,
  visit_id  uuid not null references public.site_visits(id) on delete cascade,
  kind      text not null check (kind in (
              'job_open', 'phone_click', 'telegram_click', 'application',
              'bookmark', 'search', 'saved_search', 'signup',
              'resume_saved', 'vacancy_start', 'vacancy_posted')),
  job_id    uuid references public.jobs(id) on delete cascade,
  at        timestamptz not null default now()
);
-- Once per visit, kind and vacancy: a page left open or a double tap adds
-- nothing.
create unique index site_events_once_idx on public.site_events
  (visit_id, kind, coalesce(job_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index site_events_job_idx on public.site_events (job_id, at) where job_id is not null;
create index site_events_at_idx on public.site_events (at);

alter table public.site_visits enable row level security;
alter table public.site_events enable row level security;
revoke all on public.site_visits, public.site_events from public, anon, authenticated;

create function public.log_site_visit(
  p_id uuid, p_source text, p_group text, p_host text, p_medium text,
  p_campaign text, p_landing text, p_job uuid, p_device text, p_locale text
) returns void
language sql security definer set search_path = pg_catalog as $$
  insert into public.site_visits (id, source, source_group, referrer_host, medium,
                                  campaign, landing, landing_job_id, device, locale)
  values (p_id, p_source, p_group, nullif(p_host, ''), nullif(p_medium, ''),
          nullif(p_campaign, ''), p_landing,
          (select j.id from public.jobs j where j.id = p_job), p_device, p_locale)
  on conflict (id) do nothing;
$$;

-- `page` only counts a page of the visit; anything else is an event. An event
-- of an unknown visit, or about a vacancy that is gone, is dropped.
create function public.log_site_event(p_visit uuid, p_kind text, p_job uuid default null)
returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if p_kind = 'page' then
    update public.site_visits set pages = least(pages + 1, 500) where id = p_visit;
    return;
  end if;
  if not exists (select 1 from public.site_visits where id = p_visit)
     or (p_job is not null and not exists (select 1 from public.jobs where id = p_job)) then
    return;
  end if;
  insert into public.site_events (visit_id, kind, job_id)
  values (p_visit, p_kind, p_job)
  on conflict do nothing;
end $$;

revoke all on function public.log_site_visit(uuid,text,text,text,text,text,text,uuid,text,text)
  from public, anon, authenticated;
revoke all on function public.log_site_event(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.log_site_visit(uuid,text,text,text,text,text,text,uuid,text,text) to service_role;
grant execute on function public.log_site_event(uuid,text,uuid) to service_role;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('yolla-site-visits-prune', '25 21 * * *',
      $job$ delete from public.site_visits where started_at < now() - interval '400 days'; $job$);
  end if;
end $do$;

-- The first moment of a window of whole Tashkent days that ends today.
create function public._insight_from(p_days int, p_back int default 0) returns timestamptz
language sql stable set search_path = pg_catalog as $$
  select (((now() at time zone 'Asia/Tashkent')::date
           - (least(greatest(coalesce(p_days, 30), 1), 365) * (p_back + 1) - 1))::timestamp)
         at time zone 'Asia/Tashkent';
$$;
revoke all on function public._insight_from(int, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Traffic
-- ---------------------------------------------------------------------------
-- Without p_source: every source side by side. With it: that source alone,
-- taken apart. Every figure is a number of visits, so a source's columns read
-- as a funnel.
create function public.admin_traffic(p_days int default 30, p_source text default null)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_from(p_days);
  v_prev timestamptz := public._insight_from(p_days, 1);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return (
    with v as materialized (
      select * from public.site_visits
       where started_at >= v_from and (p_source is null or source = p_source)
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
                  from generate_series((v_from at time zone 'Asia/Tashkent')::date,
                                       (now() at time zone 'Asia/Tashkent')::date, interval '1 day') g(d)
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

-- ---------------------------------------------------------------------------
-- 2. Vacancies: what draws people and what nobody opens
-- ---------------------------------------------------------------------------
-- `views` counts the website and the app (job_view_days); contacts are the
-- website's phone and Telegram taps. "Unseen" is an open vacancy that has been
-- up for three days or more and was never opened once.
create function public.admin_job_interest(
  p_days int default 30, p_sort text default 'views', p_category uuid default null,
  p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_from(p_days);
  v_day  date := (public._insight_from(p_days) at time zone 'Asia/Tashkent')::date;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return (
    with seen as materialized (
      select job_id, sum(views) total, sum(views) filter (where day >= v_day) recent
        from public.job_view_days group by job_id
    ), taps as materialized (
      select job_id, count(*) n from public.site_events
       where kind in ('phone_click', 'telegram_click') and at >= v_from and job_id is not null group by job_id
    ), apps as materialized (
      select job_id, count(*) n from public.applications where applied_at >= v_from group by job_id
    ), saves as materialized (
      select job_id, count(*) n from public.bookmarks where created_at >= v_from group by job_id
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
           limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x)
    ));
end $$;

create function public.admin_job_insight(p_job uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_from(p_days);
  v_day  date := (public._insight_from(p_days) at time zone 'Asia/Tashkent')::date;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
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
          from generate_series(v_day, (now() at time zone 'Asia/Tashkent')::date, interval '1 day') g(d)
          left join public.job_view_days v on v.job_id = j.id and v.day = g.d::date),
      'events', (select coalesce(jsonb_object_agg(kind, n), '{}') from (
          select kind, count(*) n from public.site_events where job_id = j.id and at >= v_from group by kind) e),
      'bookmarks', (select count(*) from public.bookmarks b where b.job_id = j.id),
      'applications', (select coalesce(jsonb_object_agg(current_status, n), '{}') from (
          select current_status, count(*) n from public.applications where job_id = j.id group by 1) a),
      'sources', (select coalesce(jsonb_agg(jsonb_build_object('label', source, 'n', n) order by n desc, source), '[]') from (
          select v.source, count(*) n from public.site_events e join public.site_visits v on v.id = e.visit_id
           where e.job_id = j.id and e.kind = 'job_open' and e.at >= v_from group by 1) s))
      from public.jobs j
      left join public.companies c on c.id = j.company_id
      left join public.job_categories cat on cat.id = j.category_id
     where j.id = p_job);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Seekers
-- ---------------------------------------------------------------------------
-- How full a résumé is, of six things an employer looks for.
create function public._resume_points(p public.profiles) returns int
language sql stable set search_path = pg_catalog as $$
  select (coalesce(btrim(p.full_name), '') <> '')::int
       + (cardinality(coalesce(p.desired_positions, '{}')) > 0 or coalesce(btrim(p.headline), '') <> '')::int
       + (coalesce(btrim(p.phone), '') <> '')::int
       + (coalesce(btrim(p.summary), btrim(p.bio), '') <> '')::int
       + exists (select 1 from public.experiences e where e.profile_id = p.id)::int
       + exists (select 1 from public.profile_skills s where s.profile_id = p.id)::int;
$$;
revoke all on function public._resume_points(public.profiles) from public, anon, authenticated;

create function public.admin_seekers(
  p_days int default 30, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare v_from timestamptz := public._insight_from(p_days);
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return (
    with people as materialized (
      select p.id, p.full_name, coalesce(p.desired_positions[1], p.headline) as position,
             coalesce(p.city, p.desired_region) as city, p.created_at, p.updated_at,
             public._resume_points(p) as points, p.desired_positions, p.desired_region
        from public.profiles p where p.role = 'job_seeker' and p.created_at >= v_from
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
           limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x)
    ));
end $$;

-- ---------------------------------------------------------------------------
-- 4. Employers
-- ---------------------------------------------------------------------------
-- Companies with an owner. The imported adverts belong to nobody here, so
-- they are only counted next to them.
create function public.admin_employers(
  p_days int default 30, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_from(p_days);
  v_day  date := (public._insight_from(p_days) at time zone 'Asia/Tashkent')::date;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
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
       where v.day >= v_day group by 1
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
        from app where applied_at >= v_from group by 1
    ), fresh as (
      select co.id from co where co.created_at >= v_from
    )
    select jsonb_build_object(
      'funnel', jsonb_build_object(
          'registered', (select count(*) from public.profiles where role = 'employer' and created_at >= v_from),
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
           order by o limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)) x)
    ));
end $$;

-- ---------------------------------------------------------------------------
-- 5. One account, as its owner has lived it
-- ---------------------------------------------------------------------------
-- Opening somebody's history is itself recorded in the audit log.
create function public.admin_person(p_id uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if not exists (select 1 from public.profiles where id = p_id) then return null; end if;
  perform public.admin_audit('view_person', 'profile', p_id::text);
  return (
    select jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'role', p.role, 'created_at', p.created_at, 'updated_at', p.updated_at,
      'position', coalesce(p.desired_positions[1], p.headline), 'city', coalesce(p.city, p.desired_region),
      'locale', p.preferred_locale, 'points', public._resume_points(p), 'suspended', p.suspended_at is not null,
      'missing', to_jsonb(array_remove(array[
          case when coalesce(btrim(p.full_name), '') = '' then 'name' end,
          case when cardinality(coalesce(p.desired_positions, '{}')) = 0 and coalesce(btrim(p.headline), '') = '' then 'position' end,
          case when coalesce(btrim(p.phone), '') = '' then 'phone' end,
          case when coalesce(btrim(p.summary), btrim(p.bio), '') = '' then 'summary' end,
          case when not exists (select 1 from public.experiences e where e.profile_id = p.id) then 'experience' end,
          case when not exists (select 1 from public.profile_skills s where s.profile_id = p.id) then 'skills' end], null)),
      'sign_in', (select u.raw_app_meta_data->>'provider' from auth.users u where u.id = p.id),
      'telegram', exists (select 1 from public.telegram_links t where t.profile_id = p.id),
      'counts', jsonb_build_object(
          'applications', (select count(*) from public.applications where applicant_id = p.id),
          'bookmarks', (select count(*) from public.bookmarks where profile_id = p.id),
          'searches', (select count(*) from public.saved_searches where profile_id = p.id),
          'resume_views', (select count(*) from public.resume_views where profile_id = p.id),
          'jobs', (select count(*) from public.jobs j join public.companies c on c.id = j.company_id where c.owner_id = p.id)),
      'timeline', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'label', label, 'job_id', job_id)
                                   order by at desc), '[]') from (
          select * from (
            select p.created_at at, 'signup' kind, null::text label, null::uuid job_id
            union all select b.created_at, 'bookmark', j.title, j.id
              from public.bookmarks b join public.jobs j on j.id = b.job_id where b.profile_id = p.id
            union all select h.changed_at, 'application_' || h.status, j.title, j.id
              from public.application_status_history h join public.applications a on a.id = h.application_id
              join public.jobs j on j.id = a.job_id where a.applicant_id = p.id
            union all select s.created_at, 'saved_search', s.name, null from public.saved_searches s where s.profile_id = p.id
            union all select r.viewed_at, 'resume_viewed', c.name, null
              from public.resume_views r join public.companies c on c.id = r.company_id where r.profile_id = p.id
            union all select c.created_at, 'company', c.name, null from public.companies c where c.owner_id = p.id
            union all select j.created_at, 'job_posted', j.title, j.id
              from public.jobs j join public.companies c on c.id = j.company_id where c.owner_id = p.id
            union all select a.applied_at, 'applicant', j.title, j.id
              from public.applications a join public.jobs j on j.id = a.job_id
              join public.companies c on c.id = j.company_id where c.owner_id = p.id
          ) e order by at desc limit 100) t))
      from public.profiles p where p.id = p_id);
end $$;

do $do$
declare f text;
begin
  foreach f in array array[
    'admin_traffic(int,text)', 'admin_job_interest(int,text,uuid,int,int)', 'admin_job_insight(uuid,int)',
    'admin_seekers(int,int,int)', 'admin_employers(int,int,int)', 'admin_person(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $do$;
