-- ---------------------------------------------------------------------------
-- 0166_delivery_alerts.sql
-- Tells the admins when vacancies stop reaching the Telegram channels, or stop
-- arriving at all.
--
-- The admin pages show what is queued, but only to somebody who looks, and the
-- morning report (0159) knows of an import that brought nothing for a whole
-- day. Every five minutes check_delivery() asks private.delivery_problems()
-- what is wrong right now:
--   channel         a vacancy has waited over 20 minutes for a channel that
--                   posted nothing in the last 10 (or, busy or not, an hour)
--   posts_failed    Telegram refused three or more posts for good in a day
--   import_sources  no source could be read for two hours
--   import_reading  collected posts wait and Claude reads none of them
--   import_quiet    no new vacancy for three hours of the day (12:00-23:00)
-- A problem is told once two checks in a row have seen it, again every six
-- hours while it lasts, and once more when it is over. Nothing is sent from
-- 23:00 to 08:00 Tashkent time; what is still wrong at eight is told then.
--
-- It is told by inserting a `system` notification for each admin, so it goes
-- wherever theirs go: the bot (if their Telegram is linked), the app, the site.
-- ---------------------------------------------------------------------------
create table private.delivery_alerts (
  kind         text not null,
  subject      text not null default '',   -- the channel's chat id
  detail       text not null,
  first_seen   timestamptz not null default now(),
  seen_at      timestamptz not null default now(),
  notified_at  timestamptz,
  primary key (kind, subject)
);
revoke all on private.delivery_alerts from public, anon, authenticated;

create function private.waited(p_since timestamptz) returns text
language sql stable set search_path = pg_catalog as $$
  select case when m < 120 then m || ' daqiqa' else m / 60 || ' soat' end
    from (select floor(extract(epoch from now() - p_since) / 60)::int as m) x
$$;

create function private.delivery_problems(p_hour int)
returns table (kind text, subject text, detail text)
language sql stable security definer set search_path = pg_catalog as $$
  with chats as (
    select l.chat_id, min(c.created_at) as since,
           (array_agg(coalesce(nullif(btrim(c.title), ''), c.chat_id) order by c.created_at))[1] as name
      from public._live_channel_chats() l
      join public.telegram_channels c on c.chat_id = l.chat_id and c.is_active and not c.pending
     group by l.chat_id
  ), late as (
    select ch.chat_id, ch.name, count(*) as n, min(q.opened_at) as oldest,
           (select max(p.sent_at) from public.telegram_channel_posts p where p.chat_id = ch.chat_id) as last_sent
      from chats ch
     cross join lateral public._channel_queue(ch.chat_id) q
     -- What was open before the channel was added is backlog, and may take hours.
     where q.opened_at > greatest(ch.since, now() - interval '3 days')
       and q.opened_at < now() - interval '20 minutes'
     group by 1, 2
  ), src as (
    select exists (select 1 from public.import_sources where is_active) as on_,
           (select max(created_at) from public.import_sources where is_active) as since,
           exists (select 1 from public.import_sources
                    where is_active and last_error is null and last_run_at > now() - interval '2 hours') as read_
  ), unread as (
    select count(*) as n, (array_agg(p.reason order by p.created_at desc) filter (where p.reason is not null))[1] as reason
      from public.imported_posts p
     where p.status = 'new' and p.created_at < now() - interval '1 hour'
  ), stuck as (
    select u.n, u.reason from unread u
     where u.n >= 3 and not exists (
       select 1 from public.imported_posts p
        where p.processed_at > now() - interval '1 hour'
          and (p.status = 'imported'
               or (p.status = 'not_vacancy' and p.reason is distinct from 'too short')
               or (p.status = 'rejected' and coalesce(p.reason, '') not like 'stale%')))
  )
  select 'channel', l.chat_id,
         format('«%s» kanaliga %s ta ish chiqmay turibdi, eng eskisi %s kutyapti%s',
                l.name, l.n, private.waited(l.oldest), coalesce(' (' || left(s.error, 120) || ')', ''))
    from late l left join public.telegram_chat_state s on s.chat_id = l.chat_id
   where l.oldest < now() - interval '1 hour'
      or l.last_sent is null or l.last_sent < now() - interval '10 minutes'
  union all
  select 'posts_failed', '', format('Bir kunda %s ta post Telegramga chiqmadi va qayta urinilmaydi: %s',
                                    count(*), left(coalesce(max(p.error), 'sababi nomaʼlum'), 120))
    from public.telegram_channel_posts p join chats using (chat_id)
   where p.sent_at is null and p.attempts >= 3 and p.claimed_at > now() - interval '1 day'
  having count(*) >= 3
  union all
  select 'import_sources', '', 'Eʼlon importi: 2 soatdan beri birorta manba oʻqilmadi'
    from src where on_ and not read_ and since < now() - interval '2 hours'
  union all
  select 'import_reading', '', format('Eʼlon importi: %s ta eʼlon oʻqilmay turibdi, Claude javob bermayapti%s',
                                      n, coalesce(' (' || left(reason, 160) || ')', ''))
    from stuck
  union all
  select 'import_quiet', '', 'Eʼlon importi: 3 soatdan beri birorta yangi ish qoʻshilmadi'
    from src
   where on_ and read_ and since < now() - interval '3 hours' and p_hour between 12 and 22
     and not exists (select 1 from stuck)
     and not exists (select 1 from public.jobs where source_name is not null and created_at > now() - interval '3 hours')
$$;

create function private.tell_admins(p_title text, p_lines text[]) returns void
language sql security definer set search_path = pg_catalog as $$
  insert into public.notifications (recipient_id, type, title, body, data)
  select p.id, 'system', p_title,
         array_to_string(array(select '• ' || x from unnest(p_lines) with ordinality t(x, n) where n <= 6 order by n), E'\n')
           || case when cardinality(p_lines) > 6 then format(E'\n• va yana %s ta', cardinality(p_lines) - 6) else '' end,
         '{"event": "delivery_alert"}'
    from public.profiles p
    join auth.users u on u.id = p.id and u.raw_app_meta_data ->> 'role' = 'admin'
   where p.suspended_at is null
$$;

-- p_hour: the hour in Tashkent, for the tests.
create function public.check_delivery(
  p_hour int default extract(hour from now() at time zone 'Asia/Tashkent')::int)
returns int language plpgsql security definer set search_path = pg_catalog as $$
declare v_lines text[];
begin
  insert into private.delivery_alerts as a (kind, subject, detail)
  select x.kind, x.subject, x.detail from private.delivery_problems(p_hour) x
  on conflict (kind, subject) do update set detail = excluded.detail, seen_at = now();

  -- Over before anybody was told of it.
  delete from private.delivery_alerts where notified_at is null and seen_at < now() - interval '15 minutes';
  if p_hour not between 8 and 22 then return 0; end if;

  with told as (
    update private.delivery_alerts set notified_at = now()
     where seen_at = now() and first_seen < now() - interval '4 minutes'
       and (notified_at is null or notified_at < now() - interval '6 hours')
    returning kind, subject, detail)
  select array_agg(detail order by kind, subject) into v_lines from told;
  if v_lines is not null then
    perform private.tell_admins('🔴 Yolla: nosozlik', v_lines);
  end if;

  declare v_over text[];
  begin
    with gone as (
      delete from private.delivery_alerts where seen_at < now() - interval '15 minutes' returning kind, subject)
    select array_agg(case g.kind
             when 'channel' then format('«%s» kanaliga postlar yana chiqyapti', coalesce(
               (select nullif(btrim(c.title), '') from public.telegram_channels c
                 where c.chat_id = g.subject order by c.created_at limit 1), g.subject))
             when 'posts_failed' then 'Telegram postlarni yana qabul qilyapti'
             when 'import_sources' then 'Import manbalari yana oʻqilyapti'
             when 'import_reading' then 'Eʼlonlar yana oʻqilyapti'
             else 'Yangi ishlar yana qoʻshilyapti' end order by g.kind, g.subject)
      into v_over from gone g;
    if v_over is not null then
      perform private.tell_admins('✅ Yolla: tuzaldi', v_over);
    end if;
  end;
  return coalesce(cardinality(v_lines), 0);
end $$;
revoke all on function private.waited(timestamptz), private.delivery_problems(int),
  private.tell_admins(text, text[]), public.check_delivery(int) from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('yolla-delivery-check', '*/5 * * * *', $job$ select public.check_delivery(); $job$);
  end if;
end $do$;
