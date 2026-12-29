-- A vacancy that is over leaves the Telegram channels.
--
-- A post stayed up after its vacancy closed or expired, so a channel filled
-- with jobs that no longer exist and every tap ended on a closed page. Every
-- ten minutes the bot now deletes the posts of vacancies nobody can apply to
-- any more. The row stays (removed_at), so the numbers of 0161 do not change;
-- a vacancy that opens again loses its removed rows and is owed to its
-- channels anew.
--
-- Off switch:  select cron.unschedule('yolla-channel-clean');

alter table public.telegram_channel_posts add column removed_at timestamptz;

create index telegram_channel_posts_up_idx on public.telegram_channel_posts (chat_id)
  where message_id is not null and removed_at is null;
create index telegram_channel_posts_removed_idx on public.telegram_channel_posts (job_id)
  where removed_at is not null;

-- The same rule as _channel_queue(): what would not be posted now is not kept.
-- 15 minutes after the change, so an edit that closes and opens a vacancy
-- again does not take its posts down.
create function public._channel_posts_over()
returns table (chat_id text, job_id uuid, message_id bigint)
language sql stable security definer set search_path = public as $$
  select p.chat_id, p.job_id, p.message_id
    from public.telegram_channel_posts p
    join public.jobs j on j.id = p.job_id
    join public.companies co on co.id = j.company_id
   where p.message_id is not null and p.removed_at is null
     and p.chat_id in (select l.chat_id from public._live_channel_chats() l)
     and ((j.status <> 'open' and j.updated_at < now() - interval '15 minutes')
          or j.expires_at <= now() - interval '15 minutes'
          or j.blocked_at is not null
          or co.blocked_at is not null)
$$;
revoke all on function public._channel_posts_over() from public, anon, authenticated;

-- One row per chat, with at most 100 messages: what one deleteMessages takes.
create function public.channel_posts_to_remove()
returns table (chat_id text, message_ids bigint[])
language sql stable security definer set search_path = public as $$
  select x.chat_id, array_agg(x.message_id order by x.message_id)
    from (select o.chat_id, o.message_id,
                 row_number() over (partition by o.chat_id order by o.message_id) as n
            from public._channel_posts_over() o) x
   where x.n <= 100
   group by x.chat_id
$$;
revoke all on function public.channel_posts_to_remove() from public, anon, authenticated;
grant execute on function public.channel_posts_to_remove() to service_role;

create function public.kick_channel_clean() returns bigint
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  -- Open again: the removed post is forgotten, and the queue owes a new one.
  delete from public.telegram_channel_posts p
   using public.jobs j, public.companies co
   where p.removed_at is not null
     and j.id = p.job_id and co.id = j.company_id
     and j.status = 'open' and j.blocked_at is null and co.blocked_at is null
     and (j.expires_at is null or j.expires_at > now());

  if not exists (select 1 from public._channel_posts_over()) then return null; end if;
  select nullif(value, '') into v_url
    from private.app_secrets where name = 'telegram_channel_post_url';
  if v_url is null then return null; end if;
  select coalesce(value, '') into v_secret
    from private.app_secrets where name = 'edge_shared_secret';
  return net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-edge-secret', coalesce(v_secret, '')),
    body    := '{"mode":"clean"}'::jsonb,
    timeout_milliseconds := 58000);
end;
$$;
revoke all on function public.kick_channel_clean() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('yolla-channel-clean', '*/10 * * * *', $job$ select public.kick_channel_clean(); $job$);
  end if;
end
$do$;
