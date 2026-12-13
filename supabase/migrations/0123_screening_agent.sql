-- ---------------------------------------------------------------------------
-- 0123 AI screening: the agent's side.
--
-- 0121 left the interview to an agent. The agent is the `screening-agent`
-- edge function: it asks the questions (web and the Telegram bot), and once
-- the interview is over it scores it. This migration gives it what it needs:
--
--   * screening_finish_interview(session): the agent ends an interview;
--     the session waits in `scoring`.
--   * screening_claim_scoring(limit): hands each waiting session to one run
--     (a run that dies frees it after 10 minutes). A session the model could
--     not score in 3 tries is completed on its test alone (flag
--     `scoring_failed`), the same result as no interview quota, so no
--     candidate is left waiting.
--   * kick_screening_agent(): the cron's call to the function, only when a
--     session is waiting. Every two minutes.
--
-- All service role only. Nothing here runs while no session reaches
-- `scoring`, i.e. while platform_settings['ai_screening'].enabled is false.
-- ---------------------------------------------------------------------------

alter table public.screening_sessions
  add column if not exists scoring_attempts   int not null default 0,
  add column if not exists scoring_claimed_at timestamptz;

-- The agent closes the interview: the transcript is final, scoring is next.
create or replace function public.screening_finish_interview(p_session uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.screening_sessions
     set status = 'scoring', updated_at = now()
   where id = p_session and status = 'interview';
  return found;
end;
$$;

revoke all on function public.screening_finish_interview(uuid) from public, anon, authenticated;
grant execute on function public.screening_finish_interview(uuid) to service_role;

-- The sessions one scoring run takes. Each is claimed for 10 minutes; a run
-- that crashes or times out leaves its claim to lapse and the next run tries
-- again, at most 3 times in all.
create or replace function public.screening_claim_scoring(p_limit int default 5)
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.screening_sessions
     set status         = 'completed',
         flags          = array_append(flags, 'scoring_failed'),
         overall        = public._screening_overall(test_score, null),
         recommendation = public._screening_recommendation(public._screening_overall(test_score, null)),
         completed_at   = now(),
         updated_at     = now()
   where status = 'scoring'
     and scoring_attempts >= 3
     and scoring_claimed_at < now() - interval '10 minutes';

  return query
  update public.screening_sessions s
     set scoring_attempts   = s.scoring_attempts + 1,
         scoring_claimed_at = now()
   where s.id in (
     select x.id from public.screening_sessions x
      where x.status = 'scoring'
        and x.scoring_attempts < 3
        and (x.scoring_claimed_at is null
             or x.scoring_claimed_at < now() - interval '10 minutes')
      order by x.updated_at
      limit greatest(1, least(coalesce(p_limit, 5), 20))
        for update skip locked)
  returning s.id;
end;
$$;

revoke all on function public.screening_claim_scoring(int) from public, anon, authenticated;
grant execute on function public.screening_claim_scoring(int) to service_role;

-- The cron's call: the function's URL is `screening_agent_url`, or derived
-- from the channel-post URL every install already has (as kick_job_import).
create or replace function public.kick_screening_agent()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (
    select 1 from public.screening_sessions
     where status = 'scoring'
       and (scoring_claimed_at is null or scoring_claimed_at < now() - interval '10 minutes'))
  then
    return null;
  end if;
  select nullif(value, '') into v_url
    from private.app_secrets where name = 'screening_agent_url';
  if v_url is null then
    select regexp_replace(value, '/[^/]+/?$', '/screening-agent') into v_url
      from private.app_secrets
     where name = 'telegram_channel_post_url' and coalesce(value, '') <> '';
  end if;
  if v_url is null then return null; end if;
  select coalesce(value, '') into v_secret
    from private.app_secrets where name = 'edge_shared_secret';
  return net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-edge-secret', coalesce(v_secret, '')),
    body    := '{"action":"score"}'::jsonb,
    timeout_milliseconds := 60000);
end;
$$;

revoke all on function public.kick_screening_agent() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'yolla-screening-score', '*/2 * * * *',
      $job$ select public.kick_screening_agent(); $job$
    );
  end if;
end
$do$;
