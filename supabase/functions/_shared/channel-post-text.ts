// channel-post-text.ts — the words of a Yolla Telegram channel post.
//
// Pure (no Deno, no network) so the Node test runner covers it. A channel has
// a language (`telegram_channels.lang`, 0108): uz or ru. Its posts and the
// links in them follow it: a Russian channel links to /ru/jobs/<id>.
//
// Two shapes:
//   jobPost()    — one vacancy, for trade and region channels;
//   digestPost() — the vacancies opened since the last digest, for the main
//                  channel (one post an hour instead of one per vacancy).
// Both carry a picture with the Yolla logo and the same row of links under
// the main button: post a vacancy, the list of channels, the site.

export type ChannelLang = "uz" | "ru";

export function normalizeChannelLang(raw: unknown): ChannelLang {
  return raw === "ru" ? "ru" : "uz";
}

export interface PostJob {
  id: string;
  title: string | null;
  region: string | null;
  district?: string | null;
  city?: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_period?: string | null;
  currency: string | null;
  company_name?: string | null;
}

export interface PostButton {
  text: string;
  url: string;
  /** Telegram's button colour: green / blue. Left out: the app's own. */
  style?: "success" | "primary";
}

export interface ChannelPost {
  /** HTML (Telegram parse_mode "HTML"). */
  text: string;
  /** The picture above the text. */
  photo: string;
  /** Rows of link buttons, the main one first. */
  keyboard: PostButton[][];
}

/** The public address. People only ever see this one. */
export const CHANNEL_SITE = "https://www.yollla.uz";

/**
 * The site a channel post links to: WEBAPP_URL, unless it is unset or still
 * the server's own address, which is not the brand's.
 */
export function channelSiteUrl(raw: string | null | undefined): string {
  const url = (raw ?? "").trim().replace(/\/+$/, "");
  if (!url || /^https?:\/\/([^/]+\.)?oymoysklad\.com(?=[:/]|$)/i.test(url)) return CHANNEL_SITE;
  return url;
}

/** Telegram's limit for a message text; a photo caption is 1024. */
export const TELEGRAM_TEXT_LIMIT = 4096;
export const TELEGRAM_CAPTION_LIMIT = 1024;
/** Vacancies listed in one digest; the rest are counted. */
export const DIGEST_MAX_ITEMS = 15;

// The 14 regions, stored by their Uzbek name (UZ_REGIONS on the web). The
// Russian names match webapp/src/lib/place-label.ts.
const REGION_RU: Record<string, string> = {
  "Toshkent shahri": "Ташкент",
  "Toshkent viloyati": "Ташкентская область",
  Andijon: "Андижан",
  "Farg'ona": "Фергана",
  Namangan: "Наманган",
  Samarqand: "Самарканд",
  Buxoro: "Бухара",
  Navoiy: "Навои",
  Qashqadaryo: "Кашкадарьинская область",
  Surxondaryo: "Сурхандарьинская область",
  Jizzax: "Джизак",
  Sirdaryo: "Сырдарьинская область",
  Xorazm: "Хорезм",
  "Qoraqalpog'iston": "Каракалпакстан",
};

export function regionLabel(region: string | null | undefined, lang: ChannelLang): string {
  const r = (region ?? "").trim();
  if (!r) return "";
  if (lang === "ru") return REGION_RU[r] ?? r;
  // The stored name uses a plain apostrophe; the Uzbek letter is ʻ.
  return r.replace(/'/g, "ʻ");
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function groupDigits(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const PERIOD: Record<ChannelLang, Record<string, string>> = {
  uz: { hour: "soatiga", day: "kuniga", week: "haftasiga", month: "oyiga", year: "yiliga", shift: "smenasiga", task: "ish uchun" },
  ru: { hour: "в час", day: "в день", week: "в неделю", month: "в месяц", year: "в год", shift: "за смену", task: "за работу" },
};

export function salaryLabel(
  min: number | null,
  max: number | null,
  currency: string | null,
  lang: ChannelLang,
  period?: string | null,
): string | null {
  if (min == null && max == null) return null;
  const usd = (currency ?? "UZS").toUpperCase() === "USD";
  const fmt = (n: number) => (usd ? `$${groupDigits(n)}` : groupDigits(n));
  const unit = usd ? "" : lang === "ru" ? " сум" : " soʻm";
  let amount: string;
  if (min != null && max != null) {
    amount = min === max ? `${fmt(min)}${unit}` : `${fmt(min)} – ${fmt(max)}${unit}`;
  } else if (min != null) {
    amount = lang === "ru" ? `от ${fmt(min)}${unit}` : `${fmt(min)}${unit} dan`;
  } else {
    amount = lang === "ru" ? `до ${fmt(max!)}${unit}` : `${fmt(max!)}${unit} gacha`;
  }
  const label = period && Object.hasOwn(PERIOD[lang], period) ? PERIOD[lang][period] : null;
  return label ? `${amount} ${label}` : amount;
}

// Keep the compact monthly channel format. Drafts show all explicit units.
function channelSalary(job: PostJob, lang: ChannelLang): string | null {
  const period = job.salary_period === "month" ? null : job.salary_period;
  return salaryLabel(job.salary_min, job.salary_max, job.currency, lang, period);
}

// The Telegram app opens a link without saying where it stood, so the admin
// panel could not tell these visits from direct ones (0153).
const FROM_CHANNEL = "?utm_source=telegram&utm_medium=channel";

function siteLink(webappUrl: string, lang: ChannelLang, path: string): string {
  return `${webappUrl.replace(/\/+$/, "")}/${lang}${path}${FROM_CHANNEL}`;
}

function jobUrl(webappUrl: string, lang: ChannelLang, id: string): string {
  return siteLink(webappUrl, lang, `/jobs/${id}`);
}

/** "yollla.uz": the address as people say it. */
function siteName(webappUrl: string): string {
  return webappUrl.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
}

function moreButtons(webappUrl: string, lang: ChannelLang): PostButton[][] {
  const c = COPY[lang];
  return [
    [{ text: c.postJob, url: siteLink(webappUrl, lang, "/employer/jobs/new"), style: "primary" }],
    [
      { text: c.channels, url: siteLink(webappUrl, lang, "/telegram") },
      { text: `💼 ${siteName(webappUrl)}`, url: siteLink(webappUrl, lang, "") },
    ],
  ];
}

function clip(raw: string, max: number): string {
  const s = raw.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

const COPY = {
  uz: {
    apply: "📲 Ariza qoldirish",
    postJob: "📢 Eʼlon joylash",
    channels: "🗂 Kanallar toʻplami",
    company: "Kompaniya",
    place: "Hudud",
    pay: "Maosh",
    details: "Batafsil",
    digestTitle: (n: number) => `🆕 <b>${n} ta yangi vakansiya</b>`,
    more: (n: number) => `…va yana ${n} ta vakansiya saytda`,
    all: "🔎 Barcha vakansiyalar",
  },
  ru: {
    apply: "📲 Откликнуться",
    postJob: "📢 Разместить вакансию",
    channels: "🗂 Подборка каналов",
    company: "Компания",
    place: "Регион",
    pay: "Зарплата",
    details: "Подробнее",
    digestTitle: (n: number) =>
      `🆕 <b>${n} ${ruPlural(n, "новая вакансия", "новые вакансии", "новых вакансий")}</b>`,
    more: (n: number) =>
      `…и ещё ${n} ${ruPlural(n, "вакансия", "вакансии", "вакансий")} на сайте`,
    all: "🔎 Все вакансии",
  },
} as const;

export function ruPlural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** One vacancy: its card, title, company, place, pay and the buttons. */
export function jobPost(job: PostJob, lang: ChannelLang, webappUrl: string): ChannelPost {
  const c = COPY[lang];
  const place = [regionLabel(job.region, lang), job.district ?? job.city ?? ""]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(", ");
  const salary = channelSalary(job, lang);
  const url = jobUrl(webappUrl, lang, job.id);
  const blocks = [
    `<b>${escapeHtml(clip(String(job.title ?? ""), 200))}</b>`,
    job.company_name ? `🏢 ${c.company}: ${escapeHtml(clip(job.company_name, 120))}` : null,
    place ? `📍 ${c.place}: ${escapeHtml(clip(place, 120))}` : null,
    salary ? `💰 ${c.pay}: ${escapeHtml(salary)}` : null,
    `🔗 ${c.details}: <a href="${escapeHtml(url)}">${escapeHtml(siteName(webappUrl))}</a>`,
  ].filter((l): l is string => l !== null);
  return {
    text: blocks.join("\n\n"),
    // The vacancy's own share card (logo, title, city, pay), drawn by the site.
    photo: `${webappUrl.replace(/\/+$/, "")}/${lang}/jobs/${job.id}/share/og`,
    keyboard: [[{ text: c.apply, url, style: "success" }], ...moreButtons(webappUrl, lang)],
  };
}

/**
 * The main channel's digest: up to DIGEST_MAX_ITEMS linked titles with place
 * and pay, the rest counted. `total` is how many vacancies the window held
 * (it may exceed jobs.length when the caller fetched only the first page).
 * Null when there is nothing to post.
 */
export function digestPost(
  jobs: readonly PostJob[],
  lang: ChannelLang,
  webappUrl: string,
  total: number = jobs.length,
): ChannelPost | null {
  if (jobs.length === 0 || total <= 0) return null;
  const c = COPY[lang];
  const count = Math.max(total, jobs.length);
  const items = jobs.slice(0, DIGEST_MAX_ITEMS).map((job) => {
    const facts = [
      regionLabel(job.region, lang),
      channelSalary(job, lang) ?? "",
    ].filter(Boolean);
    const title = escapeHtml(clip(String(job.title ?? ""), 70));
    const tail = facts.length ? ` — ${escapeHtml(facts.join(" · "))}` : "";
    return `• <a href="${escapeHtml(jobUrl(webappUrl, lang, job.id))}">${title}</a>${tail}`;
  });

  // Fit Telegram's limit by dropping items from the end, never mid-tag.
  const build = (shown: string[]) => {
    const rest = count - shown.length;
    return [c.digestTitle(count), "", ...shown, ...(rest > 0 ? ["", c.more(rest)] : [])].join(
      "\n",
    );
  };
  let shown = items;
  let text = build(shown);
  while (text.length > TELEGRAM_TEXT_LIMIT && shown.length > 1) {
    shown = shown.slice(0, -1);
    text = build(shown);
  }
  return {
    text,
    photo: `${webappUrl.replace(/\/+$/, "")}/${lang}/opengraph-image`,
    keyboard: [
      [{ text: c.all, url: siteLink(webappUrl, lang, "/jobs"), style: "success" }],
      ...moreButtons(webappUrl, lang),
    ],
  };
}
