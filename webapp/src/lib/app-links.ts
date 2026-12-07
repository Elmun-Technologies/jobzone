/**
 * The product's other front doors — store listings, the Telegram bot and
 * channel, Instagram — each from a public env var.
 *
 * Env-only with no defaults on purpose: a hardcoded store URL or @handle that
 * is not live yet would ship a dead link on every page. A link that is not
 * configured is simply not rendered (and the home page's apps block hides
 * itself when none are). Set them on the production environment in Vercel.
 */

function httpsUrl(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  return s.startsWith("https://") ? s : null;
}

/** "@handle", "handle" or "https://t.me/handle" → "https://t.me/handle". */
function telegramUrl(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (s.startsWith("https://")) return s;
  const handle = s.replace(/^@/, "");
  return /^[A-Za-z0-9_]{4,64}$/.test(handle) ? `https://t.me/${handle}` : null;
}

function instagramUrl(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (s.startsWith("https://")) return s;
  const handle = s.replace(/^@/, "");
  return /^[A-Za-z0-9_.]{1,30}$/.test(handle)
    ? `https://www.instagram.com/${handle}/`
    : null;
}

export interface AppLinks {
  appStore: string | null;
  playStore: string | null;
  telegramBot: string | null;
  telegramChannel: string | null;
  instagram: string | null;
}

export function appLinks(): AppLinks {
  return {
    appStore: httpsUrl(process.env.NEXT_PUBLIC_APP_STORE_URL),
    playStore: httpsUrl(process.env.NEXT_PUBLIC_PLAY_STORE_URL),
    telegramBot: telegramUrl(process.env.NEXT_PUBLIC_TELEGRAM_BOT),
    telegramChannel: telegramUrl(process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL),
    instagram: instagramUrl(process.env.NEXT_PUBLIC_INSTAGRAM),
  };
}

export function hasAnyAppLink(l: AppLinks): boolean {
  return Object.values(l).some(Boolean);
}
