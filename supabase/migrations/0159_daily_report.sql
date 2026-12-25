-- ---------------------------------------------------------------------------
-- 0159_daily_report.sql
-- Yesterday, every morning, in the admins' Telegram.
--
-- The cron calls the `daily-report` edge function at 08:30 Tashkent time (and
-- once more an hour later, for whoever the first run could not reach). It goes
-- to every admin whose Telegram is linked to the account; `daily_report_log`
-- keeps one report per chat and day. /hisobot in the bot asks for it any time.
-- Off: platform_settings['daily_report'].enabled = false (admin Sozlamalar).
-- ---------------------------------------------------------------------------
create table public.daily_report_log (
  day      date not null,
  chat_id  text not null,
  sent_at  timestamptz not null default now(),
  primary key (day, chat_id)
);
alter table public.daily_report_log enable row level security;
revoke all on public.daily_report_log from public, anon, authenticated;
grant select, insert on public.daily_report_log to service_role;

insert into public.platform_settings (key, value) values ('daily_report', '{"enabled": true}')
on conflict (key) do nothing;

create function public._daily_counts(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
  with r as (select public._insight_at(p_from) f, public._insight_at(p_to + 1) t)
  select jsonb_build_object(
    'visits', (select count(*) from public.site_visits where started_at >= f and started_at < t),
    'seekers', (select count(*) from public.profiles where role = 'job_seeker' and created_at >= f and created_at < t),
    'employers', (select count(*) from public.profiles where role = 'employer' and created_at >= f and created_at < t),
    'resumes', (select count(*) from public.profiles p where role = 'job_seeker' and created_at >= f and created_at < t
                  and public._resume_points(p) >= 3),
    'applications', (select count(*) from public.applications where applied_at >= f and applied_at < t),
    'hired', (select count(distinct application_id) from public.application_status_history
               where status = 'hired' and changed_at >= f and changed_at < t),
    'jobs', (select count(*) from public.jobs where status <> 'draft' and created_at >= f and created_at < t),
    'own_jobs', (select count(*) from public.jobs where status <> 'draft' and source_name is null and created_at >= f and created_at < t),
    'views', (select coalesce(sum(views), 0) from public.job_view_days where day between p_from and p_to),
    'cash', (select coalesce(sum(amount), 0) from public._money_lines() where cash and at >= f and at < t),
    'payments', (select count(*) from public._money_lines() where cash and amount > 0 and at >= f and at < t))
    from r;
$$;

create function public.daily_report(p_day date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_from timestamptz := public._insight_at(p_day);
  v_to   timestamptz := public._insight_at(p_day + 1);
begin
  return jsonb_build_object(
    'day', p_day,
    'now', public._daily_counts(p_day, p_day),
    -- The seven days before it: their sum, for "than usual".
    'before', public._daily_counts(p_day - 7, p_day - 1),
    -- On a Sunday the week is complete, so Monday's report closes it.
    'week', case when extract(isodow from p_day) = 7 then jsonb_build_object(
              'now', public._daily_counts(p_day - 6, p_day), 'before', public._daily_counts(p_day - 13, p_day - 7)) end,
    'line', (select jsonb_agg(coalesce(x.n, 0) order by g.d) from generate_series(p_day - 6, p_day, interval '1 day') g(d)
               left join (select (started_at at time zone 'Asia/Tashkent')::date dd, count(*) n from public.site_visits
                           where started_at >= public._insight_at(p_day - 6) and started_at < v_to group by 1) x on x.dd = g.d::date),
    'sources', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
        select source, count(*) n from public.site_visits where started_at >= v_from and started_at < v_to
         group by source order by 2 desc, 1 limit 3) x),
    'top_job', (select to_jsonb(x) from (
        select j.id, j.title, c.name as company, v.views from public.job_view_days v
          join public.jobs j on j.id = v.job_id left join public.companies c on c.id = j.company_id
         where v.day = p_day and j.status = 'open' and j.blocked_at is null order by v.views desc, j.id limit 1) x),
    -- Work many people ask for and almost nobody offers.
    'gap', (with want as (
              select tr.trade, count(distinct p.id) n from public.profiles p
               cross join lateral unnest(p.desired_positions) d
               join public._trades_of((select array_agg(distinct q) from public.profiles s, unnest(s.desired_positions) q
                                        where s.role = 'job_seeker')) tr on tr.title = d
               where p.role = 'job_seeker' and tr.trade is not null group by 1 having count(distinct p.id) >= 3
            ), have as (
              select tr.trade, count(*) n from public.jobs j
                join public._trades_of((select array_agg(distinct title) from public.jobs where status = 'open')) tr on tr.title = j.title
               where j.status = 'open' and j.blocked_at is null and (j.expires_at is null or j.expires_at > now()) group by 1)
            select jsonb_build_object('trade', w.trade, 'seekers', w.n, 'open', coalesce(h.n, 0))
              from want w left join have h using (trade) where coalesce(h.n, 0) * 2 < w.n
             order by w.n - coalesce(h.n, 0) * 2 desc, w.trade limit 1),
    'todo', jsonb_build_object(
      'reports', (select count(*) from public.content_reports where status = 'open'),
      'claims', (select count(*) from public.company_claims where status = 'pending'),
      'verifications', (select count(*) from public.worker_verification_requests where status = 'pending'),
      'topups', (select count(*) from public.wallet_transactions where kind = 'topup' and status = 'pending'
                   and created_at > now() - interval '7 days'),
      'waiting', (select count(*) from public.applications a join public.jobs j on j.id = a.job_id
                   where a.current_status = 'submitted' and j.status = 'open'
                     and a.applied_at < now() - interval '2 days' and a.applied_at > now() - interval '30 days'),
      -- Nothing imported all day while sources are on: the import has stopped.
      'import_stopped', exists (select 1 from public.import_sources where is_active)
         and not exists (select 1 from public.jobs where source_name is not null and created_at > now() - interval '24 hours')));
end $$;

create function public.daily_report_chats(p_chat text default null) returns setof text
language sql stable security definer set search_path = pg_catalog as $$
  select l.telegram_chat_id from public.telegram_links l
    join auth.users u on u.id = l.profile_id and u.raw_app_meta_data->>'role' = 'admin'
    join public.profiles p on p.id = l.profile_id and p.suspended_at is null
   where p_chat is null or l.telegram_chat_id = p_chat;
$$;
revoke all on function public._daily_counts(date, date), public.daily_report(date), public.daily_report_chats(text)
  from public, anon, authenticated;
grant execute on function public.daily_report(date), public.daily_report_chats(text) to service_role;

create function public.admin_daily_report_state() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return jsonb_build_object(
    'enabled', coalesce((select (value->>'enabled')::boolean from public.platform_settings where key = 'daily_report'), true),
    'linked', exists (select 1 from public.telegram_links where profile_id = auth.uid()),
    'admins', (select count(*) from public.daily_report_chats()),
    'last_sent', (select max(sent_at) from public.daily_report_log));
end $$;
create function public.admin_set_daily_report(p_enabled boolean) returns void
language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  insert into public.platform_settings (key, value, updated_at, updated_by)
  values ('daily_report', jsonb_build_object('enabled', coalesce(p_enabled, true)), now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  perform public.admin_audit('set_daily_report', 'setting', 'daily_report', jsonb_build_object('enabled', p_enabled));
end $$;
revoke all on function public.admin_daily_report_state(), public.admin_set_daily_report(boolean) from public, anon;
grant execute on function public.admin_daily_report_state(), public.admin_set_daily_report(boolean) to authenticated;

create function public.kick_daily_report() returns bigint
language plpgsql security definer set search_path = pg_catalog as $$
declare v_url text; v_secret text;
begin
  if not coalesce((select (value->>'enabled')::boolean from public.platform_settings where key = 'daily_report'), true) then
    return null;
  end if;
  -- Everybody has it already: the second run has nothing to do.
  if not exists (select 1 from public.daily_report_chats() c where not exists (
       select 1 from public.daily_report_log l
        where l.chat_id = c and l.day = (now() at time zone 'Asia/Tashkent')::date - 1)) then
    return null;
  end if;
  select regexp_replace(value, '/[^/]+/?$', '/daily-report') into v_url
    from private.app_secrets where name = 'telegram_channel_post_url' and coalesce(value, '') <> '';
  if v_url is null then return null; end if;
  select coalesce(value, '') into v_secret from private.app_secrets where name = 'edge_shared_secret';
  return net.http_post(url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-edge-secret', coalesce(v_secret, '')),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function public.kick_daily_report() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('yolla-daily-report', '30 3,4 * * *', $job$ select public.kick_daily_report(); $job$);
  end if;
end $do$;
