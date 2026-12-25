import {
  itemLabel,
  marketVerdict,
  providerLabel,
  serviceLabel,
  tradeName,
  verdictLabel,
  type Employers,
  type JobInterestRow,
  type Market,
  type MoneyRow,
  type Seekers,
  type TrafficSource,
} from "./insights";
import { categoryLabel } from "@/lib/category-label";
import {
  GROUP_LABEL,
  sourceLabel,
  type SourceGroup,
} from "@/lib/visits/source";

/** The reports a statistics page can hand out as a file. */
export const EXPORT_REPORTS = [
  "money",
  "market",
  "traffic",
  "jobs",
  "seekers",
  "employers",
] as const;
export type ExportReport = (typeof EXPORT_REPORTS)[number];

type Cell = string | number | boolean | null | undefined;

/** One field. Text that a spreadsheet would run as a formula is defused:
 * company names and titles are typed by strangers. */
function field(v: Cell): string {
  if (v === null || v === undefined) return "";
  // A decimal point becomes a date in a Russian Excel ("3.5" → 3 May).
  if (typeof v === "number") return String(v).replace(".", ",");
  if (typeof v === "boolean") return v ? "Ha" : "Yoʻq";
  const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Semicolons and a byte-order mark: what Excel opens as columns, with the
 * letters right, on a computer set to Uzbek or Russian. */
export function toCsv(head: string[], rows: Cell[][]): string {
  return `\ufeff${[head, ...rows].map((r) => r.map(field).join(";")).join("\r\n")}\r\n`;
}

/** "2026-12-25 14:05" in Tashkent. */
export function stamp(at: string | null): string {
  if (!at) return "";
  const t = new Date(Date.parse(at) + 5 * 3_600_000);
  return Number.isNaN(t.getTime())
    ? ""
    : t.toISOString().slice(0, 16).replace("T", " ");
}

type Sheet = { head: string[]; rows: Cell[][] };

export const moneySheet = (rows: MoneyRow[]): Sheet => ({
  head: [
    "Sana",
    "Turi",
    "Xizmat",
    "Tarif",
    "Toʻlov usuli",
    "Summa, soʻm",
    "Kim",
    "Qayerdan kelgan",
    "Toʻlov raqami",
  ],
  rows: rows.map((r) => [
    stamp(r.at),
    r.cash ? (r.amount < 0 ? "Qaytarilgan" : "Tushum") : "Hamyondan",
    serviceLabel(r.service),
    itemLabel(r),
    providerLabel(r.provider),
    r.amount,
    r.name,
    r.source ? sourceLabel(r.source) : "",
    r.ref,
  ]),
});

export const marketSheet = (m: Market): Sheet => ({
  head: [
    "Kasb",
    "Holat",
    "Ochiq vakansiya",
    "Shu davrda yangi",
    "Kompaniya",
    "Ish izlovchi",
    "Koʻrish",
    "Bitta eʼlonga koʻrish",
    "Aloqa bosish",
    "Ariza",
    "Oʻrtacha maosh, soʻm",
    "Maosh (quyi chorak)",
    "Maosh (yuqori chorak)",
    "Izlovchilar soʻragan maosh",
  ],
  rows: m.rows.map((r) => [
    tradeName(r.trade),
    verdictLabel[marketVerdict(r, m)],
    r.open,
    r.fresh,
    r.companies,
    r.seekers,
    r.views,
    r.open ? Math.round((r.views / r.open) * 10) / 10 : 0,
    r.contacts,
    r.applications,
    r.pay,
    r.pay_low,
    r.pay_high,
    r.want,
  ]),
});

export const trafficSheet = (rows: TrafficSource[]): Sheet => ({
  head: [
    "Manba",
    "Turi",
    "Tashrif",
    "Oldingi davr",
    "Ish ochgan",
    "Aloqa bosgan",
    "Ariza bergan",
    "Roʻyxatdan oʻtgan",
    "Eʼlon bergan",
  ],
  rows: rows.map((s) => [
    sourceLabel(s.source),
    GROUP_LABEL[s.group as SourceGroup] ?? s.group,
    s.visits,
    s.prev_visits,
    s.opened,
    s.contacted,
    s.applied,
    s.signed_up,
    s.posted,
  ]),
});

export const jobsSheet = (rows: JobInterestRow[]): Sheet => ({
  head: [
    "Vakansiya",
    "Kompaniya",
    "Kategoriya",
    "Shahar",
    "Import",
    "Joylangan",
    "Koʻrish",
    "Jami koʻrish",
    "Aloqa",
    "Ariza",
    "Saqlangan",
    "Havola",
  ],
  rows: rows.map((j) => [
    j.title,
    j.company,
    j.category ? categoryLabel("uz", { name: j.category }) : null,
    j.city,
    j.imported,
    stamp(j.posted_at),
    j.views,
    j.total_views,
    j.contacts,
    j.applications,
    j.bookmarks,
    `https://www.yollla.uz/jobs/${j.id}`,
  ]),
});

export const seekersSheet = (rows: Seekers["rows"]): Sheet => ({
  head: [
    "Ism",
    "Lavozim",
    "Shahar",
    "Roʻyxatdan oʻtgan",
    "Rezyume (6 dan)",
    "Ariza",
    "Oxirgi faollik",
  ],
  rows: rows.map((p) => [
    p.name,
    p.position,
    p.city,
    stamp(p.created_at),
    p.points,
    p.applications,
    stamp(p.active_at),
  ]),
});

export const employersSheet = (rows: Employers["rows"]): Sheet => ({
  head: [
    "Kompaniya",
    "Shahar",
    "Ochilgan",
    "Tasdiqlangan",
    "Vakansiya",
    "Ochiq",
    "Koʻrish",
    "Ariza",
    "Javob berilgan",
    "Javob vaqti, soat",
    "Ishga olgan",
  ],
  rows: rows.map((c) => [
    c.name,
    c.city,
    stamp(c.created_at),
    c.verified,
    c.jobs,
    c.open,
    c.views,
    c.applications,
    c.answered,
    c.hours === null ? null : Math.round(c.hours * 10) / 10,
    c.hired,
  ]),
});
