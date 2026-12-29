-- A way into the channels that have no public @username.
--
-- Telegram lets one account own only a few public channels, so 21 of the 37
-- are private: a vacancy is posted there, but the site and the app had no
-- link to show and nobody could join. The bot now makes an invite link for
-- each one (telegram-channel-post, the hourly run) and keeps it here; both
-- clients read it with the row (0083's policy). The link is meant to be public.

alter table public.telegram_channels
  add column invite_url text,
  add constraint telegram_channels_invite_url_check
    check (invite_url ~ '^https://t\.me/(\+|joinchat/)[A-Za-z0-9_-]{8,64}$');

comment on column public.telegram_channels.invite_url is
  'Invite link of a channel without a @username, made by the bot (0167).';

-- The link belongs to the chat: a row pointed at another chat loses it, and
-- the next hourly run makes the new one.
create or replace function public.tg_channel_invite_follows_chat()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.chat_id is distinct from old.chat_id
     and new.invite_url is not distinct from old.invite_url then
    new.invite_url := null;
  end if;
  return new;
end;
$$;
revoke all on function public.tg_channel_invite_follows_chat() from public, anon, authenticated;

create trigger trg_channel_invite_follows_chat
  before update of chat_id on public.telegram_channels
  for each row execute function public.tg_channel_invite_follows_chat();
