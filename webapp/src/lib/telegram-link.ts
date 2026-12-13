/**
 * Links for connecting a person's Telegram to their account (0115): the bot
 * finishes the link when it receives `/start <token>`, which a
 * t.me/<bot>?start=<token> link sends with one tap. The bot's username comes
 * from the server (telegram_bot_username()), the token from
 * start_telegram_link(); both are checked here so a stray value never ends
 * up in a link.
 */

const BOT_USERNAME = /^[A-Za-z0-9_]{5,32}$/;
// start_telegram_link() mints 32 hex characters; Telegram allows up to 64
// of [A-Za-z0-9_-] in a start parameter.
const START_TOKEN = /^[A-Za-z0-9_-]{1,64}$/;

/** The bot's chat, or null for a name that is not a Telegram username. */
export function botUrl(bot: string | null | undefined): string | null {
  const name = bot?.trim().replace(/^@/, "") ?? "";
  return BOT_USERNAME.test(name) ? `https://t.me/${name}` : null;
}

/** The one-tap link that sends `/start <token>` to the bot. */
export function botStartUrl(
  bot: string | null | undefined,
  token: string | null | undefined,
): string | null {
  const base = botUrl(bot);
  const t = token?.trim() ?? "";
  return base && START_TOKEN.test(t) ? `${base}?start=${t}` : null;
}
