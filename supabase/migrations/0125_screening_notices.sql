-- ---------------------------------------------------------------------------
-- 0125 AI screening: what the pages need.
--
--   * The candidate is told. A new screening session raises a notification
--     (type `system`, data.event `screening_invite`) that links to the
--     screening page; every channel (in-app, Telegram, push, email) gets it
--     through the usual pipeline.
--   * The employer is told about a strong result (data.event
--     `screening_strong`), and only that: one notice per completed candidate
--     would be noise on a vacancy with sixty of them.
--   * my_screenings(): the caller's sessions, so the applications list can
--     show "take the screening" without one call per application.
--   * my_screening(application) also names the vacancy and the company.
--
-- The stored title and body are Uzbek; clients and notify-dispatch rebuild
-- them in the reader's language from `data` (a client that predates this shows
-- the stored text).
-- ---------------------------------------------------------------------------

create or replace function public.trg_screening_session_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_owner uuid;
  v_name  text;
begin
  begin
    if tg_op = 'INSERT' then
      select j.title into v_title from public.jobs j where j.id = new.job_id;
      insert into public.notifications (recipient_id, type, title, body, data)
      values (
        new.seeker_id,
        'system',
        'Saralash bosqichi',
        format('«%s» vakansiyasi uchun qisqa test va suhbatdan oʻting', coalesce(v_title, '')),
        jsonb_build_object(
          'event', 'screening_invite',
          'application_id', new.application_id,
          'job_id', new.job_id,
          'job_title', v_title));
    elsif new.status = 'completed' and old.status <> 'completed'
          and new.recommendation = 'strong' then
      select j.title, c.owner_id into v_title, v_owner
        from public.jobs j join public.companies c on c.id = j.company_id
       where j.id = new.job_id;
      select nullif(btrim(p.full_name), '') into v_name
        from public.profiles p where p.id = new.seeker_id;
      if v_owner is not null then
        insert into public.notifications (recipient_id, type, title, body, data)
        values (
          v_owner,
          'system',
          'Kuchli nomzod',
          format('%s «%s» vakansiyasi saralashidan yuqori natija bilan oʻtdi',
                 coalesce(v_name, 'Nomzod'), coalesce(v_title, '')),
          jsonb_build_object(
            'event', 'screening_strong',
            'application_id', new.application_id,
            'job_id', new.job_id,
            'job_title', v_title,
            'applicant_name', v_name));
      end if;
    end if;
  exception when others then
    -- A notice must never undo the screening step that raised it.
    raise warning 'screening notice not sent for session %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function public.trg_screening_session_notify() from public, anon, authenticated;

drop trigger if exists trg_screening_session_notify on public.screening_sessions;
create trigger trg_screening_session_notify
  after insert or update of status on public.screening_sessions
  for each row execute function public.trg_screening_session_notify();

-- The caller's own screening sessions: where each stands, never a score.
create or replace function public.my_screenings()
returns table (application_id uuid, job_id uuid, status text, expires_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select s.application_id, s.job_id, s.status, s.expires_at
    from public.screening_sessions s
   where s.seeker_id = auth.uid()
   order by s.created_at desc;
$$;

revoke all on function public.my_screenings() from public, anon;
grant execute on function public.my_screenings() to authenticated;

-- my_screening: as 0121, plus the vacancy and company the page names.
create or replace function public.my_screening(p_application uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.screening_sessions;
begin
  select * into s from public.screening_sessions x where x.application_id = p_application;
  if s.id is null or s.seeker_id is distinct from auth.uid() then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'status', s.status,
    'lang', s.lang,
    'track', s.track_code,
    'job_id', s.job_id,
    'job_title', (select j.title from public.jobs j where j.id = s.job_id),
    'company_name', (select c.name from public.jobs j
                       join public.companies c on c.id = j.company_id
                      where j.id = s.job_id),
    'expires_at', s.expires_at,
    'test_minutes', (select t.test_minutes from public.screening_tracks t where t.code = s.track_code),
    'test_size', (select t.test_size from public.screening_tracks t where t.code = s.track_code),
    'test', case when s.status = 'testing' then
              jsonb_build_object(
                'deadline', s.test_deadline,
                'items', (select coalesce(jsonb_agg(jsonb_build_object(
                                  'prompt', i -> 'prompt', 'options', i -> 'options')
                                  order by ord), '[]'::jsonb)
                            from jsonb_array_elements(s.test_items) with ordinality as e(i, ord)))
            end,
    'transcript', s.transcript);
end;
$$;

revoke all on function public.my_screening(uuid) from public, anon;
grant execute on function public.my_screening(uuid) to authenticated;
