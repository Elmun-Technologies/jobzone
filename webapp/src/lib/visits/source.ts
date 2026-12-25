/**
 * Where a visit came from, told from what the browser gives: the campaign tags
 * in the address, the referring host and the in-app browser. Pure, so the
 * server route, the admin panel and the tests share one list.
 */
export type SourceGroup =
  "ai" | "search" | "social" | "messenger" | "own" | "referral" | "direct";

interface Known {
  code: string;
  group: SourceGroup;
  label: string;
  /** Referring hosts; a subdomain counts as its parent. */
  hosts?: string[];
  /** Other spellings of utm_source. */
  tags?: string[];
  /** The app's own browser, by user agent. */
  agent?: RegExp;
}

const KNOWN: Known[] = [
  // AI assistants.
  {
    code: "chatgpt",
    group: "ai",
    label: "ChatGPT",
    hosts: ["chatgpt.com", "chat.openai.com", "openai.com"],
    tags: ["chatgpt", "openai"],
  },
  {
    code: "perplexity",
    group: "ai",
    label: "Perplexity",
    hosts: ["perplexity.ai"],
    tags: ["perplexity"],
  },
  {
    code: "gemini",
    group: "ai",
    label: "Gemini",
    hosts: ["gemini.google.com", "bard.google.com"],
    tags: ["gemini"],
  },
  {
    code: "claude",
    group: "ai",
    label: "Claude",
    hosts: ["claude.ai"],
    tags: ["claude", "anthropic"],
  },
  {
    code: "copilot",
    group: "ai",
    label: "Copilot",
    hosts: ["copilot.microsoft.com", "copilot.com"],
    tags: ["copilot"],
  },
  {
    code: "deepseek",
    group: "ai",
    label: "DeepSeek",
    hosts: ["deepseek.com"],
    tags: ["deepseek"],
  },
  {
    code: "grok",
    group: "ai",
    label: "Grok",
    hosts: ["grok.com", "x.ai"],
    tags: ["grok"],
  },
  {
    code: "yandex_alice",
    group: "ai",
    label: "Yandex Alisa",
    hosts: ["alice.yandex.ru", "ya.ru/alisa"],
    tags: ["alice", "alisa"],
  },
  {
    code: "other_ai",
    group: "ai",
    label: "Boshqa AI",
    hosts: ["you.com", "phind.com", "poe.com", "meta.ai", "mistral.ai"],
  },
  // Search.
  {
    code: "google_jobs",
    group: "search",
    label: "Google Jobs",
    tags: ["google_jobs_apply", "google_jobs"],
  },
  { code: "google", group: "search", label: "Google", tags: ["google"] },
  {
    code: "yandex",
    group: "search",
    label: "Yandex",
    hosts: ["ya.ru"],
    tags: ["yandex"],
  },
  {
    code: "bing",
    group: "search",
    label: "Bing",
    hosts: ["bing.com"],
    tags: ["bing"],
  },
  {
    code: "duckduckgo",
    group: "search",
    label: "DuckDuckGo",
    hosts: ["duckduckgo.com"],
    tags: ["duckduckgo"],
  },
  {
    code: "mailru_search",
    group: "search",
    label: "Mail.ru qidiruvi",
    hosts: ["go.mail.ru"],
  },
  {
    code: "other_search",
    group: "search",
    label: "Boshqa qidiruv",
    hosts: ["search.brave.com", "ecosia.org", "search.yahoo.com", "baidu.com"],
  },
  // Messengers and mail.
  {
    code: "telegram",
    group: "messenger",
    label: "Telegram",
    hosts: ["t.me", "telegram.org", "telegram.me", "org.telegram.messenger"],
    tags: ["telegram", "tg"],
    agent: /Telegram/i,
  },
  {
    code: "whatsapp",
    group: "messenger",
    label: "WhatsApp",
    hosts: ["whatsapp.com", "wa.me", "com.whatsapp"],
    tags: ["whatsapp"],
    agent: /WhatsApp/i,
  },
  {
    code: "email",
    group: "messenger",
    label: "Email",
    hosts: [
      "mail.google.com",
      "com.google.android.gm",
      "e.mail.ru",
      "mail.yandex.ru",
      "mail.yandex.com",
      "outlook.live.com",
      "outlook.office.com",
    ],
    tags: ["email", "newsletter"],
  },
  // Social networks.
  {
    code: "instagram",
    group: "social",
    label: "Instagram",
    hosts: ["instagram.com"],
    tags: ["instagram", "ig"],
    agent: /Instagram/i,
  },
  {
    code: "facebook",
    group: "social",
    label: "Facebook",
    hosts: ["facebook.com", "fb.com", "fb.me", "messenger.com"],
    tags: ["facebook", "fb", "meta"],
    agent: /FBAN|FBAV/,
  },
  {
    code: "tiktok",
    group: "social",
    label: "TikTok",
    hosts: ["tiktok.com"],
    tags: ["tiktok"],
    agent: /musical_ly|Bytedance|TikTok/i,
  },
  {
    code: "youtube",
    group: "social",
    label: "YouTube",
    hosts: ["youtube.com", "youtu.be"],
    tags: ["youtube"],
  },
  {
    code: "linkedin",
    group: "social",
    label: "LinkedIn",
    hosts: ["linkedin.com", "lnkd.in"],
    tags: ["linkedin"],
    agent: /LinkedInApp/i,
  },
  {
    code: "vk",
    group: "social",
    label: "VK",
    hosts: ["vk.com", "vk.ru"],
    tags: ["vk"],
  },
  {
    code: "ok",
    group: "social",
    label: "Odnoklassniki",
    hosts: ["ok.ru"],
    tags: ["ok"],
  },
  {
    code: "x",
    group: "social",
    label: "X (Twitter)",
    hosts: ["x.com", "twitter.com", "t.co"],
    tags: ["twitter", "x"],
  },
  {
    code: "threads",
    group: "social",
    label: "Threads",
    hosts: ["threads.net", "threads.com"],
    tags: ["threads"],
  },
];

export const DIRECT = "direct";
export const REFERRAL = "referral";

export const GROUP_LABEL: Record<SourceGroup, string> = {
  ai: "AI yordamchilar",
  search: "Qidiruv tizimlari",
  social: "Ijtimoiy tarmoqlar",
  messenger: "Messenjer va pochta",
  own: "Oʻz kanallarimiz",
  referral: "Boshqa saytlar",
  direct: "Toʻgʻridan-toʻgʻri",
};

export function sourceLabel(code: string): string {
  if (code === DIRECT) return "Toʻgʻridan-toʻgʻri";
  if (code === REFERRAL) return "Boshqa sayt";
  // The table's codes allow two letters and up.
  return KNOWN.find((k) => dbCode(k.code) === code)?.label ?? code;
}

/** `x` and `ok`/`vk` as stored: the column takes 2–40 characters. */
function dbCode(code: string): string {
  return code === "x" ? "x_twitter" : code;
}

const under = (host: string, parent: string) =>
  host === parent || host.endsWith("." + parent);

/** "https://www.Google.com/search?q=…" → "google.com"; an Android app's
 * referrer keeps its package name. Never the path or the query. */
export function referrerHost(referrer: string): string | null {
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    return host && host.length <= 120 ? host : null;
  } catch {
    return null;
  }
}

/** A tag as it may be kept: short, plain, and never an address or a number
 * that could point at a person. */
export function cleanTag(raw: unknown, max = 60): string | null {
  if (typeof raw !== "string") return null;
  const tag = raw.trim().slice(0, max);
  if (!tag || tag.includes("@") || /\d{7,}/.test(tag)) return null;
  return /^[\p{L}\p{N} _.|:/+-]+$/u.test(tag) ? tag : null;
}

export interface Arrival {
  referrerHost?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  userAgent?: string | null;
}

export function classifySource(a: Arrival): {
  source: string;
  group: SourceGroup;
} {
  const found = (k: Known) => ({ source: dbCode(k.code), group: k.group });
  const host = a.referrerHost?.toLowerCase() ?? "";

  // The tag wins: apps strip the referrer, and ChatGPT adds its own.
  const tags = [a.utmCampaign, a.utmSource].map((t) =>
    (t ?? "").toLowerCase().replace(/^www\./, ""),
  );
  for (const tag of tags) {
    if (!tag) continue;
    const hit = KNOWN.find(
      (k) => k.tags?.includes(tag) || k.hosts?.some((h) => under(tag, h)),
    );
    if (hit) return found(hit);
  }

  if (host) {
    const hit = KNOWN.find((k) => k.hosts?.some((h) => under(host, h)));
    if (hit) return found(hit);
    // google.co.uz, google.ru …; yandex.uz, yandex.ru …
    if (
      /(^|\.)google\.[a-z.]{2,6}$/.test(host) ||
      host === "com.google.android.googlequicksearchbox"
    )
      return { source: "google", group: "search" };
    if (/(^|\.)yandex\.[a-z.]{2,6}$/.test(host))
      return { source: "yandex", group: "search" };
  }

  const app = KNOWN.find((k) => k.agent?.test(a.userAgent ?? ""));
  if (app) return found(app);
  if (host || tags[1]) return { source: REFERRAL, group: "referral" };
  return { source: DIRECT, group: "direct" };
}

/** Robots, link previews and headless browsers are not visitors. */
export function isRobot(userAgent: string | null | undefined): boolean {
  const ua = userAgent ?? "";
  return (
    ua.length < 20 ||
    /bot\b|bot[/;_-]|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|gtmetrix|uptime|monitor|curl|wget|python|axios|go-http|facebookexternalhit|chatgpt-user|perplexity-user|claude-user/i.test(
      ua,
    )
  );
}

export function deviceOf(userAgent: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(userAgent)) return "tablet";
  return /mobi|iphone|ipod|android/i.test(userAgent) ? "mobile" : "desktop";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v);

export const LANDING_LABEL: Record<string, string> = {
  home: "Bosh sahifa",
  jobs: "Ishlar roʻyxati",
  job: "Eʼlon sahifasi",
  map: "Xarita",
  company: "Kompaniya sahifasi",
  companies: "Kompaniyalar",
  region: "Hudud sahifasi",
  trade: "Kasb sahifasi",
  tariffs: "Tariflar",
  telegram_page: "Telegram kanallar",
  resume: "Rezyume yaratish",
  employer: "Ish beruvchilarga",
  sign_in: "Kirish",
  account: "Shaxsiy kabinet",
  other: "Boshqa sahifa",
};

/** The kind of page behind a path, and the vacancy when it is one. The admin
 * panel itself is never counted (null). */
export function pageKind(
  pathname: string,
): { kind: string; jobId: string | null } | null {
  const [first = "", second = ""] = pathname
    .replace(/^\/(uz|ru|en)(?=\/|$)/, "")
    .split("/")
    .filter(Boolean);
  if (first.startsWith("admin")) return null;
  if (first === "jobs")
    return isUuid(second)
      ? { kind: "job", jobId: second.toLowerCase() }
      : { kind: "jobs", jobId: null };
  const kinds: Record<string, string> = {
    "": "home",
    explore: "map",
    companies: second ? "company" : "companies",
    hudud: "region",
    ish: "trade",
    tariflar: "tariffs",
    pricing: "tariffs",
    telegram: "telegram_page",
    resumes: "resume",
    employer: "employer",
    "sign-in": "sign_in",
    "sign-up": "sign_in",
    account: "account",
  };
  return { kind: kinds[first] ?? "other", jobId: null };
}

export const EVENT_KINDS = [
  "page",
  "job_open",
  "phone_click",
  "telegram_click",
  "application",
  "bookmark",
  "search",
  "saved_search",
  "signup",
  "resume_saved",
  "vacancy_start",
  "vacancy_posted",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
