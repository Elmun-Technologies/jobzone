-- 0091_chat_provisioning_and_message_guards.sql
-- Hardens direct-message provisioning, message write invariants, soft-delete
-- conversation previews, and read-receipt ↔ notification synchronization.
--
-- Fixes four concrete gaps across 0004, 0005, 0010, 0067, and 0073:
--   1. Concurrent `get_or_create_direct_conversation` calls between the same
--      pair (double-click or simultaneous initiation from both sides) both saw
--      `v_id is null` under READ COMMITTED and created duplicate 1:1 threads.
--      Also `start_direct_conversation` (0010) remained callable without the
--      0067 checks, and neither function revoked default PUBLIC execute.
--   2. `public.messages` accepted blank/whitespace-only text messages,
--      unbounded content payloads, and cross-conversation moves on UPDATE when
--      a sender belonged to both conversations.
--   3. Soft-deleting the latest message (`deleted_at = now()`) left
--      `conversations.last_message_id` pointing at the deleted row.
--   4. Updating `conversation_participants.last_read_at` left the conversation's
--      in-app `type = 'message'` notifications unread in the bell badge.

-- ---------------------------------------------------------------------------
-- 1. Concurrency-safe 1:1 conversation provisioning
-- ---------------------------------------------------------------------------
create or replace function public.get_or_create_direct_conversation(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_other is null or p_other = v_me then
    raise exception 'cannot start a conversation with yourself'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_other) then
    raise exception 'profile % does not exist', p_other
      using errcode = 'P0002';
  end if;

  -- Symmetric pair lock: (A -> B) and (B -> A) hash to the exact same key, so
  -- concurrent initiations serialize cleanly instead of creating two threads.
  perform pg_advisory_xact_lock(
    hashtext('direct_dm'),
    hashtext(least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text))
  );

  select c.id into v_id
  from public.conversations c
  where c.type = 'direct'
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = c.id and cp.profile_id = v_me
    )
    and exists (
      select 1 from public.conversation_participants cp
      where cp.conversation_id = c.id and cp.profile_id = p_other
    )
    and (
      select count(*) from public.conversation_participants cp
      where cp.conversation_id = c.id
    ) = 2
  order by c.last_message_at desc nulls last, c.created_at asc
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.conversations (type) values ('direct') returning id into v_id;
  insert into public.conversation_participants (conversation_id, profile_id)
    values (v_id, v_me), (v_id, p_other);
  return v_id;
end;
$$;

create or replace function public.start_direct_conversation(other_profile_id uuid)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.get_or_create_direct_conversation(other_profile_id);
$$;

revoke all on function public.get_or_create_direct_conversation(uuid) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

revoke all on function public.start_direct_conversation(uuid) from public;
grant execute on function public.start_direct_conversation(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Message write validation & immutable provenance
-- ---------------------------------------------------------------------------
create or replace function public.validate_message_write()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.conversation_id is distinct from old.conversation_id
       or new.sender_id is distinct from old.sender_id
       or new.created_at is distinct from old.created_at then
      raise exception 'message_identity_immutable' using errcode = '42501';
    end if;
  end if;

  if new.content is not null then
    new.content := nullif(btrim(new.content), '');
  end if;

  if new.deleted_at is null then
    if new.type = 'text'
       and new.content is null
       and nullif(btrim(coalesce(new.attachment_url, '')), '') is null then
      raise exception 'message_content_empty' using errcode = '22023';
    end if;

    if new.content is not null and char_length(new.content) > 4000 then
      raise exception 'message_content_too_long' using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_messages_validate_write on public.messages;
create trigger trg_messages_validate_write
  before insert or update on public.messages
  for each row execute function public.validate_message_write();

-- ---------------------------------------------------------------------------
-- 3. Soft-delete preview maintenance & notification guard
-- ---------------------------------------------------------------------------
create or replace function public.on_message_soft_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_id uuid;
  v_prev_at timestamptz;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    select m.id, m.created_at
      into v_prev_id, v_prev_at
      from public.messages m
     where m.conversation_id = new.conversation_id
       and m.deleted_at is null
     order by m.created_at desc, m.id desc
     limit 1;

    update public.conversations c
       set last_message_id = v_prev_id,
           last_message_at = v_prev_at
     where c.id = new.conversation_id
       and c.last_message_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_message_soft_delete on public.messages;
create trigger trg_message_soft_delete
  after update of deleted_at on public.messages
  for each row execute function public.on_message_soft_delete();

create or replace function public.notify_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deleted_at is not null then
    return new;
  end if;

  insert into public.notifications (recipient_id, type, title, body, data)
  select cp.profile_id,
         'message',
         'New message',
         left(coalesce(new.content, ''), 120),
         jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id)
  from public.conversation_participants cp
  where cp.conversation_id = new.conversation_id
    and cp.profile_id <> new.sender_id;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Mark conversation message notifications read when participant reads chat
-- ---------------------------------------------------------------------------
create or replace function public.sync_message_notifications_on_read()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.last_read_at is not null
     and (old.last_read_at is null or new.last_read_at > old.last_read_at) then
    update public.notifications
       set is_read = true
     where recipient_id = new.profile_id
       and type = 'message'
       and is_read = false
       and data->>'conversation_id' = new.conversation_id::text
       and created_at <= new.last_read_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_message_notifications_on_read on public.conversation_participants;
create trigger trg_sync_message_notifications_on_read
  after update of last_read_at on public.conversation_participants
  for each row execute function public.sync_message_notifications_on_read();
