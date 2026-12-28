-- ---------------------------------------------------------------------------
-- 0161_claude_5_6_and_channel_delivery.sql
--
-- 1. Claude Opus 5.6 and Sonnet 5.6 in the admin's model list, and two choices
--    instead of one: the agents (interview, résumé, employer bot, job text)
--    and the vacancy import. Both start on Opus 5.6; the import makes over a
--    thousand calls a day, the agents a few dozen, so its model can be turned
--    down on its own when the bill matters more.
-- 2. The import posts that an account without credit turned into "failed" go
--    back in the queue.
-- 3. Every open vacancy reaches every Telegram channel it belongs to. Until
--    now a post was one attempt made the moment the vacancy opened: a rate
--    limit or a restart lost it, a channel added later never saw the earlier
--    vacancies, and the main channel got a digest of 15 titles an hour. Now
--    what is owed to a channel is *derived* (open vacancies that match it,
--    minus the ones already posted there), so nothing can fall out of the
--    queue, and a cron pays it off every minute within Telegram's limits.
-- ---------------------------------------------------------------------------

-- ── 1. Claude models ────────────────────────────────────────────────────────

create or replace function public.claude_model_names()
returns text[] language sql immutable as $$
  select array['claude-opus-5-6', 'claude-sonnet-5-6',
               'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']
$$;

-- Stored as platform_settings['claude_model'] (agents) and
-- ['claude_import_model'] (import). The choice made before (Haiku 5.5) is
-- dropped on purpose: everything moves to Opus 5.6.
delete from public.platform_settings where key = 'claude_model';

-- One function with a default, so a caller that names no use (an edge worker
-- from before this migration) still gets an answer.
drop function public.claude_model();
create function public.claude_model(p_use text default 'agents')
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.value ->> 'model'
       from public.platform_settings s
      where s.key = case p_use when 'import' then 'claude_import_model' else 'claude_model' end
        and (s.value ->> 'model') = any (public.claude_model_names())),
    'claude-opus-5-6'
  )
$$;
revoke all on function public.claude_model(text) from public, anon;
grant execute on function public.claude_model(text) to authenticated, service_role;

drop function public.admin_set_claude_model(text);
create function public.admin_set_claude_model(p_model text, p_use text default 'agents')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_key  text := case p_use when 'agents' then 'claude_model' when 'import' then 'claude_import_model' end;
  v_from text;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  if v_key is null then raise exception 'unknown use'; end if;
  if p_model is null or not (p_model = any (public.claude_model_names())) then
    raise exception 'unknown model';
  end if;
  v_from := public.claude_model(p_use);

  insert into public.platform_settings (key, value, updated_at, updated_by)
    values (v_key, jsonb_build_object('model', p_model), now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = now(), updated_by = auth.uid();

  if v_from is distinct from p_model then
    perform public.admin_audit(
      'integration.model', 'integration', v_key,
      jsonb_build_object('from', v_from, 'to', p_model, 'use', p_use)
    );
  end if;
end;
$$;
revoke all on function public.admin_set_claude_model(text, text) from public, anon;
grant execute on function public.admin_set_claude_model(text, text) to authenticated;

-- ── 2. Posts the API refused to read ────────────────────────────────────────
-- A refusal of the account (no credit, a model it may not use) is a 4xx that
-- the import counted against the post: three of them and the post was closed.
-- claim_import_posts() closes the ones older than three days by itself.
update public.imported_posts
   set status = 'new', attempts = 0, claimed_at = null, processed_at = null
 where status in ('new', 'failed')
   and reason like 'anthropic 4%';

-- ── 3. Channel delivery ─────────────────────────────────────────────────────

-- One row per vacancy and chat, once a run has taken it. Keyed by chat, not by
-- telegram_channels.id: a chat mapped twice, or moved to another trade, never
-- gets the same vacancy again.
create table public.telegram_channel_posts (
  chat_id     text not null,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  claimed_at  timestamptz,
  attempts    int not null default 0,
  sent_at     timestamptz,
  message_id  bigint,
  lang        text,   -- of the post and of the words on its card
  photo_id    text,   -- the card's Telegram id, for the other channels
  error       text,
  primary key (chat_id, job_id)
);
create index telegram_channel_posts_job_idx on public.telegram_channel_posts (job_id);
alter table public.telegram_channel_posts enable row level security;
revoke all on public.telegram_channel_posts from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_channel_posts to service_role;

-- When a chat may be written to next, and what is wrong with it. Apart from
-- telegram_channels because that table is readable by visitors.
create table public.telegram_chat_state (
  chat_id     text primary key,
  post_after  timestamptz not null default now(),
  error       text,
  error_at    timestamptz
);
alter table public.telegram_chat_state enable row level security;
revoke all on public.telegram_chat_state from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_chat_state to service_role;

-- The vacancies a chat has not been given yet. The same map as the public
-- network page: main = every vacancy; region = every vacancy in it; trade =
-- every vacancy of it, except where a trade + region pair takes it instead.
-- Plain SQL with no settings of its own, so the planner can inline it; only
-- the definer functions below may call it.
create function public._channel_queue(p_chat text)
returns table (job_id uuid, opened_at timestamptz, attempts int)
language sql stable as $$
  select j.id, coalesce(j.first_published_at, j.posted_at, j.created_at), coalesce(p.attempts, 0)
    from public.jobs j
    join public.companies co on co.id = j.company_id and co.blocked_at is null
    left join public.telegram_channel_posts p on p.chat_id = p_chat and p.job_id = j.id
   where j.status = 'open'
     and j.blocked_at is null
     and (j.expires_at is null or j.expires_at > now())
     and (p.job_id is null
          or (p.sent_at is null and p.attempts < 3
              and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')))
     and exists (
       select 1 from public.telegram_channels c
        where c.chat_id = p_chat and c.is_active and not c.pending
          and (c.category_id is null or c.category_id = j.category_id)
          and (c.region is null or c.region = j.region)
          and not (c.category_id is not null and c.region is null and exists (
                select 1 from public.telegram_channels x
                 where x.is_active and not x.pending
                   and x.category_id = j.category_id and x.region = j.region)))
$$;
revoke all on function public._channel_queue(text) from public, anon, authenticated;

create function public._live_channel_chats()
returns table (chat_id text, is_main boolean, lang text)
language sql stable as $$
  select c.chat_id,
         bool_or(c.category_id is null and c.region is null),
         (array_agg(c.lang order by c.created_at))[1]
    from public.telegram_channels c
   where c.is_active and not c.pending
   group by c.chat_id
$$;
revoke all on function public._live_channel_chats() from public, anon, authenticated;

-- The function before this one already posted each vacancy that opened after a
-- trade or region channel was added; written down here, or they would all be
-- posted there a second time. The main channel only had digests: it gets every
-- vacancy, so one that failed to send back then is still in the network.
insert into public.telegram_channel_posts (chat_id, job_id, claimed_at, attempts, sent_at)
select l.chat_id, q.job_id, q.opened_at, 1, q.opened_at
  from public._live_channel_chats() l
  cross join lateral public._channel_queue(l.chat_id) q
 where not l.is_main
   and q.opened_at > (select max(c.created_at) from public.telegram_channels c where c.chat_id = l.chat_id);

-- Hands one run the next posts of the chats that may be written to now, and
-- keeps each of them for that run (55 s). New vacancies come first, for every
-- chat; what is left of a chat's 15 goes to the backlog, oldest first, so a
-- channel reads in the order the vacancies opened. The backlog also has a limit
-- over all chats: the site draws a card for each vacancy as it is posted, and
-- 35 channels at once would slow it down for its visitors. A card one channel
-- already got is sent on by its Telegram id (photo_id) and not drawn again.
create function public.claim_channel_posts(
  p_per_chat int default 15, p_chats int default 60, p_backlog int default 45)
returns table (
  chat_id text, lang text, is_main boolean, fresh boolean, attempts int, chat_error text, job jsonb
)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_chat record;
  v_left int := greatest(0, coalesce(p_backlog, 45));
  v_jobs uuid[];
  v_old  int;
begin
  insert into public.telegram_chat_state (chat_id)
  select l.chat_id from public._live_channel_chats() l
  on conflict (chat_id) do nothing;

  for v_chat in
    select s.chat_id, s.error, l.is_main, l.lang
      from public.telegram_chat_state s
      join public._live_channel_chats() l on l.chat_id = s.chat_id
     where s.post_after <= now()
       and exists (select 1 from public._channel_queue(s.chat_id))
     -- The main channel owes the most, so it is served in every run.
     order by l.is_main desc, s.post_after
     limit greatest(1, least(100, coalesce(p_chats, 60)))
       for update of s skip locked
  loop
    select array_agg(x.job_id), count(*) filter (where not x.is_fresh) into v_jobs, v_old
      from (select q.job_id, q.opened_at > now() - interval '1 hour' as is_fresh,
                   row_number() over (partition by q.opened_at > now() - interval '1 hour'
                                      order by q.opened_at, q.job_id) as n
              from public._channel_queue(v_chat.chat_id) q
             order by 2 desc, 3
             limit greatest(1, least(18, coalesce(p_per_chat, 15)))) x
     where x.is_fresh or x.n <= v_left;
    -- Only backlog here and none left to give: this chat is first next time.
    continue when v_jobs is null;
    v_left := v_left - v_old;

    update public.telegram_chat_state s
       set post_after = now() + interval '55 seconds'
     where s.chat_id = v_chat.chat_id;

    return query
    with taken as (
      insert into public.telegram_channel_posts as t (chat_id, job_id, lang, claimed_at, attempts)
      select v_chat.chat_id, x, v_chat.lang, now(), 1 from unnest(v_jobs) x
      on conflict (chat_id, job_id) do update
        set claimed_at = now(), attempts = t.attempts + 1, lang = excluded.lang
      returning t.job_id, t.attempts
    )
    select v_chat.chat_id, v_chat.lang, v_chat.is_main, o.at > now() - interval '1 hour',
           t.attempts, v_chat.error,
           jsonb_build_object(
             'id', j.id, 'title', j.title, 'region', j.region, 'district', j.district,
             'city', j.city, 'salary_min', j.salary_min, 'salary_max', j.salary_max,
             'salary_period', j.salary_period, 'currency', j.currency,
             'company_name', co.name, 'photo_id', (
               select e.photo_id from public.telegram_channel_posts e
                where e.job_id = j.id and e.lang = v_chat.lang and e.photo_id is not null
                order by e.sent_at desc limit 1))
      from taken t
      join public.jobs j on j.id = t.job_id
      join public.companies co on co.id = j.company_id
      cross join lateral (select coalesce(j.first_published_at, j.posted_at, j.created_at) as at) o
     order by o.at > now() - interval '1 hour' desc, o.at, j.id;
  end loop;
end;
$$;
revoke all on function public.claim_channel_posts(int, int, int) from public, anon, authenticated;
grant execute on function public.claim_channel_posts(int, int, int) to service_role;

-- Every minute; no call when nothing is owed to a chat that may be written to.
create function public.kick_channel_posts() returns bigint
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if not exists (
    select 1
      from public._live_channel_chats() l
      left join public.telegram_chat_state s on s.chat_id = l.chat_id
     where coalesce(s.post_after, now()) <= now()
       and exists (select 1 from public._channel_queue(l.chat_id))) then
    return null;
  end if;
  select nullif(value, '') into v_url
    from private.app_secrets where name = 'telegram_channel_post_url';
  if v_url is null then return null; end if;
  select coalesce(value, '') into v_secret
    from private.app_secrets where name = 'edge_shared_secret';
  return net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-edge-secret', coalesce(v_secret, '')),
    body    := '{"mode":"post"}'::jsonb,
    timeout_milliseconds := 58000);
end;
$$;
revoke all on function public.kick_channel_posts() from public, anon, authenticated;

-- What the admin's Telegram page shows for each live channel.
create function public.admin_channel_delivery()
returns table (chat_id text, sent bigint, sent_today bigint, queued bigint, failed bigint,
               last_sent_at timestamptz, error text, error_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return query
  select l.chat_id, coalesce(p.sent, 0), coalesce(p.sent_today, 0),
         (select count(*) from public._channel_queue(l.chat_id)),
         coalesce(p.failed, 0), p.last_sent_at, s.error, s.error_at
    from public._live_channel_chats() l
    left join public.telegram_chat_state s on s.chat_id = l.chat_id
    left join lateral (
      select count(*) filter (where t.sent_at is not null) as sent,
             count(*) filter (where t.sent_at >=
               (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent')) as sent_today,
             count(*) filter (where t.sent_at is null and t.attempts >= 3) as failed,
             max(t.sent_at) as last_sent_at
        from public.telegram_channel_posts t
       where t.chat_id = l.chat_id) p on true;
end;
$$;
revoke all on function public.admin_channel_delivery() from public, anon;
grant execute on function public.admin_channel_delivery() to authenticated;

-- The hourly digest is gone; its other half, keeping the bot's webhook
-- connected, stays as a cron of its own.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.unschedule('yolla-telegram-digest');
    exception when others then
      -- Never scheduled here. (Left running it does no harm: the function
      -- no longer knows the mode.)
      raise notice 'yolla-telegram-digest not unscheduled (%)', sqlerrm;
    end;
    perform cron.schedule('yolla-channel-posts', '* * * * *', $job$ select public.kick_channel_posts(); $job$);
    perform cron.schedule(
      'yolla-telegram-webhook', '5 * * * *',
      $job$
        select net.http_post(
          url     := s.value,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-edge-secret', coalesce(
              (select value from private.app_secrets where name = 'edge_shared_secret'), '')),
          body    := '{"mode":"webhook"}'::jsonb
        )
          from private.app_secrets s
         where s.name = 'telegram_channel_post_url'
           and coalesce(s.value, '') <> '';
      $job$
    );
  end if;
end
$do$;
