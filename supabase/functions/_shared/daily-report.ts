// daily-report.ts — the morning report's words. Pure: the numbers come from
// `daily_report(day)` (migration 0159); telegram.ts sends what this returns.
//
// Uzbek only, like the admin panel. A number is compared with the average of
// the seven days before it, and only when that average means something.

export interface DayCounts {
  visits: number;
  seekers: number;
  employers: number;
  resumes: number;
  applications: number;
  hired: number;
  jobs: number;
  own_jobs: number;
  views: number;
  cash: number;
  payments: number;
}

export interface DailyReport {
  day: string;
  now: DayCounts;
  before: DayCounts;
  week: { now: DayCounts; before: DayCounts } | null;
  line: number[] | null;
  sources: { source: string; n: number }[];
  top_job: { id: string; title: string; company: string | null; views: number } | null;
  gap: { trade: string; seekers: number; open: number } | null;
  todo: {
    reports: number;
    claims: number;
    verifications: number;
    topups: number;
    waiting: number;
    import_stopped: boolean;
  };
}

const MONTHS =
  "yanvar,fevral,mart,aprel,may,iyun,iyul,avgust,sentabr,oktabr,noyabr,dekabr".split(",");
const WEEKDAYS =
  "yakshanba,dushanba,seshanba,chorshanba,payshanba,juma,shanba".split(",");

/** "24-dekabr, payshanba" */
export function dayName(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}, ${WEEKDAYS[d.getUTCDay()]}`;
}

/** Yesterday (or, with 0, today) in Tashkent. */
export function reportDay(now: number, back = 1): string {
  return new Date(now + 5 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const group = (n: number) =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** " ▲ odatdagidan 35% koʻp", or nothing for a small or ordinary change. */
export function trend(now: number, usual: number): string {
  if (usual < 3) return "";
  const p = Math.round(((now - usual) / usual) * 100);
  if (Math.abs(p) < 10) return " (odatdagidek)";
  return p > 0 ? ` ▲ odatdagidan ${p}% koʻp` : ` ▼ odatdagidan ${-p}% kam`;
}

/** Seven days as bars; "" when there is nothing to draw. */
export function spark(values: number[] | null): string {
  if (!values || values.length < 2) return "";
  const max = Math.max(...values);
  if (max <= 0) return "";
  return values
    .map((v) => "▁▂▃▄▅▆▇█"[v <= 0 ? 0 : Math.max(1, Math.round((v / max) * 7))])
    .join("");
}

const SOURCES: Record<string, string> = {
  direct: "toʻgʻridan-toʻgʻri",
  google: "Google",
  yandex: "Yandex",
  telegram: "Telegram",
  instagram: "Instagram",
  facebook: "Facebook",
  chatgpt: "ChatGPT",
  tiktok: "TikTok",
  youtube: "YouTube",
};
const sourceName = (s: string) => SOURCES[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

/** The day in one sentence: the best thing that happened, else the plain truth. */
export function headline(r: DailyReport): string {
  const { now: n } = r;
  const usual = r.before.visits / 7;
  if (n.hired > 0)
    return `🤝 Kecha ${group(n.hired)} kishi Yolla orqali ish topdi. Hammasi shuning uchun!`;
  if (n.cash > 0) return `💰 Kecha ${group(n.cash)} soʻm tushdi.`;
  if (r.line && n.visits >= 20 && n.visits === Math.max(...r.line) && n.visits > usual * 1.1)
    return "🚀 Haftaning eng gavjum kuni boʻldi.";
  if (n.own_jobs > 0 && n.own_jobs > (r.before.own_jobs / 7) * 1.5)
    return `🏢 Ish beruvchilar faol: oʻzlari ${group(n.own_jobs)} ta vakansiya joyladi.`;
  if (n.applications > 0 && n.applications > (r.before.applications / 7) * 1.5)
    return "📨 Arizalar odatdagidan ancha koʻp.";
  if (usual >= 20 && n.visits < usual * 0.7)
    return "🌙 Kecha tinch kun boʻldi, tashrif odatdagidan kam.";
  if (n.visits === 0 && r.before.visits === 0)
    return "🌱 Tashriflar hisobi endi boshlanmoqda, sonlar kundan-kunga toʻladi.";
  return "☕ Kecha odatdagi kun boʻldi.";
}

/** One thing worth doing with these numbers, or null. The day picks which, so
 * the same thought does not come every morning. */
export function idea(r: DailyReport): string | null {
  const { now: n } = r;
  const all: string[] = [];
  if (r.gap)
    all.push(
      `${group(r.gap.seekers)} kishi «${esc(r.gap.trade)}» ishini izlayapti, ochiq eʼlon esa ` +
        `${r.gap.open ? `atigi ${group(r.gap.open)} ta` : "bitta ham yoʻq"}. Shunday kompaniyalarga taklif bersangiz, birinchi kundanoq nomzod topiladi.`,
    );
  if (n.visits >= 50 && n.applications * 100 < n.visits)
    all.push(
      "100 tashrifdan 1 tasi ham ariza yozmayapti. Eng koʻp ochilgan eʼlonlarda maosh va telefon borligini tekshiring.",
    );
  if (n.seekers >= 5 && n.resumes * 2 < n.seekers)
    all.push(
      `Yangi ${group(n.seekers)} ish izlovchidan ${group(n.resumes)} tasi rezyume toʻldirgan. Ularga rezyume agentini eslatish foyda beradi.`,
    );
  const top = r.sources[0];
  if (top && n.visits >= 50 && top.n / n.visits > 0.6)
    all.push(
      `Tashriflarning ${Math.round((top.n / n.visits) * 100)}% bitta manbadan (${sourceName(top.source)}). Ikkinchi manbani ham kuchaytirish xavfsizroq.`,
    );
  if (all.length === 0) return null;
  return all[Math.floor(Date.parse(r.day) / 86_400_000) % all.length];
}

export interface ReportMessage {
  text: string;
  buttons: { text: string; url: string }[][];
}

export function dailyReportMessage(
  r: DailyReport,
  site: string,
  opts: { today?: boolean } = {},
): ReportMessage {
  const { now: n, before: b, todo: t } = r;
  const usual = (key: keyof DayCounts) => trend(n[key], b[key] / 7);
  const admin = `${site}/uz/admin`;
  const link = (path: string, text: string) => `<a href="${admin}/${path}">${text}</a>`;
  const out: string[] = [];

  if (opts.today) {
    out.push(`📊 <b>Bugun, ${dayName(r.day)}</b>`, "Kun hali tugamagan, sonlar shu paytgacha.");
  } else {
    out.push(`☀️ <b>Xayrli tong!</b> ${dayName(r.day)} hisoboti.`, "", `<b>${headline(r)}</b>`);
  }

  // A running day is not compared with whole ones.
  const vs = (key: keyof DayCounts) => (opts.today ? "" : usual(key));
  out.push("", `👀 Tashrif: <b>${group(n.visits)}</b>${vs("visits")}`);
  if (r.sources.length && n.visits > 0)
    out.push(
      `      ${r.sources
        .map((s) => `${esc(sourceName(s.source))} ${Math.round((s.n / n.visits) * 100)}%`)
        .join(" · ")}`,
    );
  const bars = opts.today ? "" : spark(r.line);
  if (bars) out.push(`      <code>${bars}</code> 7 kun`);
  out.push(
    `👤 Yangi odam: <b>${group(n.seekers + n.employers)}</b> (${group(n.seekers)} ish izlovchi, ${group(n.employers)} ish beruvchi)`,
    `📄 Rezyume: <b>${group(n.resumes)}</b>`,
    `📨 Ariza: <b>${group(n.applications)}</b>${vs("applications")}`,
    `📌 Yangi vakansiya: <b>${group(n.jobs)}</b>, ish beruvchining oʻzi joylagani ${group(n.own_jobs)}`,
  );
  if (n.hired) out.push(`🤝 Ishga olindi: <b>${group(n.hired)}</b>`);
  // While everything is free there is no money line to stare at.
  if (n.cash || b.cash)
    out.push(`💰 Tushum: <b>${group(n.cash)} soʻm</b>, ${group(n.payments)} ta toʻlov${vs("cash")}`);
  if (r.top_job && r.top_job.views >= 5)
    out.push(
      `🔥 Kun eʼloni: <a href="${site}/uz/jobs/${r.top_job.id}">${esc(cut(r.top_job.title, 60))}</a>` +
        `${r.top_job.company ? ` (${esc(cut(r.top_job.company, 40))})` : ""}, ${group(r.top_job.views)} marta ochildi`,
    );

  if (r.week && !opts.today) {
    const w = r.week;
    const row = (label: string, key: keyof DayCounts, unit = "") => {
      const c = trend(w.now[key], w.before[key]).replace("odatdagidan", "oʻtgan haftadan").replace("odatdagidek", "oʻzgarmadi");
      return `${label}: <b>${group(w.now[key])}${unit}</b>${c}`;
    };
    out.push(
      "",
      "📅 <b>Hafta yakuni</b>",
      row("Tashrif", "visits"),
      row("Ariza", "applications"),
      row("Yangi ish izlovchi", "seekers"),
      row("Ish beruvchi vakansiyasi", "own_jobs"),
      ...(w.now.cash || w.before.cash ? [row("Tushum", "cash", " soʻm")] : []),
    );
  }

  const todo = [
    t.import_stopped &&
      `🔴 Bir kundan beri birorta eʼlon import qilinmadi: ${link("import", "manbalarni tekshiring")}`,
    t.reports > 0 && `• ${link("reports", `${group(t.reports)} ta shikoyat`)} javob kutmoqda`,
    t.claims > 0 && `• ${link("company-claims", `${group(t.claims)} kishi`)} «bu kompaniya meniki» degan`,
    t.topups > 0 && `• ${link("finance", `${group(t.topups)} ta hamyon toʻldirish`)} tasdiq kutmoqda`,
    t.verifications > 0 && `• ${link("verification", `${group(t.verifications)} ishchi`)} tekshiruv kutmoqda`,
    t.waiting > 0 &&
      `• ${link("analytics/employers", `${group(t.waiting)} ta ariza`)}ga ish beruvchi 2 kundan beri javob bermagan`,
  ].filter((x): x is string => Boolean(x));
  out.push("", ...(todo.length ? ["⚡️ <b>Bugun eʼtibor bering</b>", ...todo] : ["✅ Sizni kutayotgan ish yoʻq."]));

  const thought = opts.today ? null : idea(r);
  if (thought) out.push("", `💡 ${thought}`);

  const range = `from=${r.day}&to=${r.day}`;
  return {
    text: out.join("\n"),
    buttons: [
      [
        { text: "📊 Toʻliq hisobot", url: `${admin}/analytics?${range}` },
        { text: "🗓 Kalendar", url: `${admin}/analytics/calendar` },
      ],
      [
        { text: "🧭 Bozor", url: `${admin}/analytics/market` },
        { text: "💰 Pul", url: `${admin}/analytics/money?${range}` },
      ],
    ],
  };
}
