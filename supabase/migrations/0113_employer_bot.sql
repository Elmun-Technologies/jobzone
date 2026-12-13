-- 0113_employer_bot.sql
-- The employer bot: an employer writes a vacancy to the Yolla bot in their own
-- words, Claude turns it into a draft (telegram-webhook), the bot shows the
-- draft with buttons, and one tap publishes it under the employer's company.
--
--   telegram_job_drafts          what the bot read from a chat, until it is
--                                published or cancelled (service role only);
--   telegram_bot_account(chat)   who the chat belongs to: the linked profile,
--                                its company, whether it may publish;
--   telegram_link_by_phone(...)  links a chat to the Yolla account whose
--                                confirmed phone the user shared with the bot
--                                (Telegram's own contact, user_id = sender);
--   telegram_bot_publish(...)    files the draft as a job of the chat's
--                                company. It inserts AS the employer
--                                (request.jwt.claims.sub), so every guard on
--                                jobs (blocked company, paid listings) treats
--                                it exactly like a post from the web form.
--
-- A chat that is not linked, or has no company yet, still gets its draft: the
-- bot sends a link that opens the web post form pre-filled (auth-last).

create table if not exists public.telegram_job_drafts (
  id          uuid primary key default gen_random_uuid(),
  chat_id     text not null,
  source_text text not null check (char_length(source_text) <= 8000),
  vacancy     jsonb not null,
  status      text not null default 'pending'
              check (status in ('pending', 'published', 'cancelled')),
  job_id      uuid references public.jobs(id) on delete set null,
  profile_id  uuid references public.profiles(id) on delete set null,
  -- Messages read into this draft (each was a model call): the hourly cap.
  reads       integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  decided_at  timestamptz
);

create index if not exists telegram_job_drafts_chat_idx
  on public.telegram_job_drafts (chat_id, created_at desc);

alter table public.telegram_job_drafts enable row level security;
-- No policies: only the bot (service role) reads and writes drafts.
revoke all on public.telegram_job_drafts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Who a chat belongs to.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_bot_account(p_chat_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_profile uuid;
  v_company public.companies%rowtype;
begin
  select profile_id into v_profile
    from public.telegram_links
   where telegram_chat_id = btrim(coalesce(p_chat_id, ''));
  if v_profile is null then
    return jsonb_build_object('linked', false);
  end if;

  select * into v_company
    from public.companies
   where owner_id = v_profile
   order by created_at desc
   limit 1;

  return jsonb_build_object(
    'linked', true,
    'profile_id', v_profile,
    'company_id', v_company.id,
    'company_name', v_company.name,
    'company_blocked', v_company.blocked_at is not null
  );
end;
$$;

revoke all on function public.telegram_bot_account(text) from public, anon, authenticated;
grant execute on function public.telegram_bot_account(text) to service_role;

-- ---------------------------------------------------------------------------
-- Link a chat by the phone the user shared. Only a confirmed phone of a live
-- account counts; the webhook passes it on only when the contact is the
-- sender's own (contact.user_id = from.id), which Telegram vouches for.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_link_by_phone(
  p_chat_id  text,
  p_phone    text,
  p_username text default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chat   text := btrim(coalesce(p_chat_id, ''));
  v_digits text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_user   text := left(nullif(btrim(coalesce(p_username, '')), ''), 64);
  v_uid    uuid;
begin
  if v_chat = '' or char_length(v_digits) < 9 or char_length(v_digits) > 15 then
    return 'invalid';
  end if;

  select u.id into v_uid
    from auth.users u
    join public.profiles p on p.id = u.id
   where regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_digits
     and u.phone_confirmed_at is not null
     and u.deleted_at is null
     and (u.banned_until is null or u.banned_until < now())
   limit 1;
  if v_uid is null then
    return 'no_account';
  end if;

  delete from public.telegram_links
   where telegram_chat_id = v_chat
     and profile_id <> v_uid;

  insert into public.telegram_links (profile_id, telegram_chat_id, username, linked_at)
  values (v_uid, v_chat, v_user, now())
  on conflict (profile_id) do update
    set telegram_chat_id = excluded.telegram_chat_id,
        username         = excluded.username,
        linked_at        = now();

  return 'linked';
end;
$$;

revoke all on function public.telegram_link_by_phone(text, text, text)
  from public, anon, authenticated;
grant execute on function public.telegram_link_by_phone(text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- What a draft still lacks before it may go live: the same fields the web
-- form insists on (pay, place, trade) plus a title.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_draft_missing(p_vacancy jsonb)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    case when nullif(btrim(coalesce(p_vacancy->>'title', '')), '') is null
         then 'title' end,
    case when coalesce(nullif(p_vacancy->>'salary_min', ''), nullif(p_vacancy->>'salary_max', ''))
              is null
         then 'salary' end,
    case when nullif(btrim(coalesce(p_vacancy->>'region', '')), '') is null
          and nullif(btrim(coalesce(p_vacancy->>'city', '')), '') is null
         then 'place' end,
    case when not exists (
           select 1 from public.job_categories
            where slug = nullif(btrim(coalesce(p_vacancy->>'category', '')), '')
              and is_active is not false)
         then 'category' end
  ], null);
$$;

revoke all on function public.telegram_draft_missing(jsonb) from public, anon, authenticated;
grant execute on function public.telegram_draft_missing(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Publish a draft as a job of the chat's company.
--   published   the job is open (posting is free);
--   payment     paid listings are on and this is not the company's first
--               vacancy: the job is a draft waiting to be paid on the web;
--   incomplete  `missing` names what the draft lacks;
--   not_linked / no_company / blocked / gone / already / error.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_bot_publish(
  p_draft_id uuid,
  p_chat_id  text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draft    public.telegram_job_drafts%rowtype;
  v_profile  uuid;
  v_company  public.companies%rowtype;
  v          jsonb;
  v_missing  text[];
  v_charged  boolean;
  v_claims   text := current_setting('request.jwt.claims', true);
  v_job_id   uuid;
  v_min      numeric;
  v_max      numeric;
  v_region   text;
  v_city     text;
  v_district text;
  v_job_type text;
  v_period   text;
  v_currency text;
  v_phone    text;
begin
  select * into v_draft
    from public.telegram_job_drafts
   where id = p_draft_id
     and chat_id = btrim(coalesce(p_chat_id, ''))
     for update;
  if not found then
    return jsonb_build_object('status', 'gone');
  end if;
  if v_draft.status = 'published' then
    return jsonb_build_object('status', 'already', 'job_id', v_draft.job_id);
  end if;
  if v_draft.status <> 'pending' or v_draft.created_at < now() - interval '1 day' then
    return jsonb_build_object('status', 'gone');
  end if;

  select profile_id into v_profile
    from public.telegram_links
   where telegram_chat_id = v_draft.chat_id;
  if v_profile is null then
    return jsonb_build_object('status', 'not_linked');
  end if;

  select * into v_company
    from public.companies
   where owner_id = v_profile
   order by created_at desc
   limit 1;
  if v_company.id is null then
    return jsonb_build_object('status', 'no_company');
  end if;
  if v_company.blocked_at is not null then
    return jsonb_build_object('status', 'blocked');
  end if;

  v := v_draft.vacancy;
  v_missing := public.telegram_draft_missing(v);
  if cardinality(v_missing) > 0 then
    return jsonb_build_object('status', 'incomplete', 'missing', to_jsonb(v_missing));
  end if;

  begin
    v_min := nullif((v->>'salary_min')::numeric, 0);
    v_max := nullif((v->>'salary_max')::numeric, 0);
  exception when others then
    return jsonb_build_object('status', 'incomplete', 'missing', jsonb_build_array('salary'));
  end;
  if v_min is not null and v_min < 0 then v_min := null; end if;
  if v_max is not null and v_max < 0 then v_max := null; end if;
  if v_min is not null and v_max is not null and v_min > v_max then v_max := null; end if;
  if v_min is null and v_max is null then
    return jsonb_build_object('status', 'incomplete', 'missing', jsonb_build_array('salary'));
  end if;

  v_region := nullif(btrim(coalesce(v->>'region', '')), '');
  if v_region is not null and not (v_region = any (public.import_region_names())) then
    v_region := null;
  end if;
  v_city := left(nullif(btrim(coalesce(v->>'city', '')), ''), 120);
  v_district := left(nullif(btrim(coalesce(v->>'district', '')), ''), 120);
  v_job_type := nullif(btrim(coalesce(v->>'job_type', '')), '');
  if v_job_type is not null and v_job_type not in
     ('full_time','part_time','contract','internship','temporary','rotational') then
    v_job_type := null;
  end if;
  v_period := coalesce(nullif(btrim(coalesce(v->>'salary_period', '')), ''), 'month');
  if v_period not in ('hour','day','week','month','year','shift','task') then
    v_period := 'month';
  end if;
  v_currency := upper(coalesce(nullif(btrim(coalesce(v->>'currency', '')), ''), 'UZS'));
  if v_currency not in ('UZS','USD') then v_currency := 'UZS'; end if;
  v_phone := left(nullif(btrim(coalesce(v->>'contact_phone', '')), ''), 32);

  -- Paid listings (off by default, 0100): like the web form, the company's
  -- first vacancy is free and a later one waits as a draft to be paid.
  v_charged := public.listing_payment_required() and exists (
    select 1 from public.jobs j
     where j.company_id = v_company.id and j.first_published_at is not null
  );

  -- Insert as the employer: the guards on jobs read auth.uid().
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_profile, 'role', 'authenticated')::text,
    true
  );
  begin
    insert into public.jobs (
      company_id, posted_by, title, description, requirements, category_id,
      job_type, city, region, district, country, salary_min, salary_max,
      currency, salary_period, salary_gross, contact_phone,
      show_phone_on_listing, status
    ) values (
      v_company.id,
      v_profile,
      left(btrim(v->>'title'), 120),
      left(nullif(btrim(coalesce(v->>'description', '')), ''), 5000),
      left(nullif(btrim(coalesce(v->>'requirements', '')), ''), 3000),
      (select id from public.job_categories where slug = btrim(v->>'category')),
      v_job_type,
      coalesce(v_city, v_district, v_region),
      v_region,
      v_district,
      'UZ',
      v_min,
      v_max,
      v_currency,
      v_period,
      false,
      v_phone,
      v_phone is not null,
      case when v_charged then 'draft' else 'open' end
    )
    returning id into v_job_id;
  exception when others then
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    return jsonb_build_object('status', 'error', 'detail', left(sqlerrm, 200));
  end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  update public.telegram_job_drafts
     set status = 'published',
         job_id = v_job_id,
         profile_id = v_profile,
         decided_at = now(),
         updated_at = now()
   where id = v_draft.id;

  return jsonb_build_object(
    'status', case when v_charged then 'payment' else 'published' end,
    'job_id', v_job_id
  );
end;
$$;

revoke all on function public.telegram_bot_publish(uuid, text) from public, anon, authenticated;
grant execute on function public.telegram_bot_publish(uuid, text) to service_role;
