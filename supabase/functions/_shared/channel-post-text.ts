// channel-post-text.ts — the words of a Yolla Telegram channel post.
//
// Pure (no Deno, no network) so the Node test runner covers it. A channel has
// a language (`telegram_channels.lang`, 0108): uz or ru. Its posts and the
// links in them follow it: a Russian channel links to /ru/jobs/<id>.
//
// Every channel, the main one included, gets one post per vacancy (0161).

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

export interface ChannelPost {
  /** HTML (Telegram parse_mode "HTML"). */
  text: string;
  button: { text: string; url: string };
}

/** Telegram's limit for a photo caption (a message text may have 4096). */
export const TELEGRAM_CAPTION_LIMIT = 1024;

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

function jobUrl(webappUrl: string, lang: ChannelLang, id: string): string {
  return `${webappUrl.replace(/\/+$/, "")}/${lang}/jobs/${id}${FROM_CHANNEL}`;
}

function clip(raw: string, max: number): string {
  const s = raw.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

const COPY = {
  uz: {
    apply: "📲 Ariza qoldirish",
    applyHint: "👉 Ariza qoldirish uchun tugmani bosing:",
  },
  ru: {
    apply: "📲 Откликнуться",
    applyHint: "👉 Чтобы откликнуться, нажмите кнопку:",
  },
} as const;

/** One vacancy: title, company, place, pay, and an apply button. */
export function jobPost(job: PostJob, lang: ChannelLang, webappUrl: string): ChannelPost {
  const c = COPY[lang];
  const place = [regionLabel(job.region, lang), job.district ?? job.city ?? ""]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(", ");
  const salary = channelSalary(job, lang);
  const lines = [
    `🆕 <b>${escapeHtml(clip(String(job.title ?? ""), 200))}</b>`,
    job.company_name ? `🏢 ${escapeHtml(clip(job.company_name, 120))}` : null,
    place ? `📍 ${escapeHtml(place)}` : null,
    salary ? `💰 ${escapeHtml(salary)}` : null,
    "",
    c.applyHint,
  ].filter((l): l is string => l !== null);
  return {
    text: lines.join("\n"),
    button: { text: c.apply, url: jobUrl(webappUrl, lang, job.id) },
  };
}
