/** Shapes and wording of the statistics section (/admin/analytics, 0153, 0157, 0158).
 * Pure: pages and tests share it. */
import { groupNumber } from "@/lib/format";
import { categoryLabel } from "@/lib/category-label";

export interface Labelled {
  label: string;
  n: number;
}
export interface DayPoint {
  d: string;
  n: number;
}

export interface TrafficSource {
  source: string;
  group: string;
  visits: number;
  prev_visits: number;
  opened: number;
  contacted: number;
  applied: number;
  signed_up: number;
  posted: number;
}
export interface Traffic {
  totals: {
    visits: number;
    prev_visits: number;
    pages: number;
    opened: number;
    contacted: number;
    applied: number;
    signed_up: number;
    resume: number;
    posted: number;
    one_page: number;
  };
  since: string | null;
  daily: DayPoint[];
  sources: TrafficSource[];
  hosts: Labelled[];
  campaigns: Labelled[];
  landings: Labelled[];
  devices: Labelled[];
  locales: Labelled[];
  hours: number[];
  jobs: { id: string; title: string; company: string | null; n: number }[];
}

export const JOB_SORTS = [
  "views",
  "contacts",
  "applications",
  "lost",
  "unseen",
] as const;
export type JobSort = (typeof JOB_SORTS)[number];

export interface JobInterestRow {
  id: string;
  title: string;
  city: string | null;
  category: string | null;
  company: string | null;
  imported: boolean;
  posted_at: string;
  views: number;
  total_views: number;
  contacts: number;
  applications: number;
  bookmarks: number;
}
export interface JobInterestGroup {
  id?: string | null;
  name: string;
  open: number;
  views: number;
  per_job: number;
  unseen: number;
  contacts?: number;
  applications?: number;
}
export interface JobInterest {
  summary: {
    open: number;
    viewed: number;
    unseen: number;
    views: number;
    contacts: number;
    applications: number;
    bookmarks: number;
  };
  categories: JobInterestGroup[];
  regions: JobInterestGroup[];
  total: number;
  rows: JobInterestRow[];
}

export interface JobInsight {
  id: string;
  title: string;
  status: string;
  company: string | null;
  category: string | null;
  city: string | null;
  posted_at: string | null;
  expires_at: string | null;
  source: string | null;
  quality: number;
  missing: string[];
  views_total: number;
  daily: DayPoint[];
  events: Record<string, number>;
  bookmarks: number;
  applications: Record<string, number>;
  sources: Labelled[];
}

export interface Seekers {
  funnel: Record<
    "registered" | "resume" | "applied" | "answered" | "interview" | "hired",
    number
  >;
  points: number[];
  sign_in: Labelled[];
  regions: Labelled[];
  positions: (Labelled & { open: number })[];
  total: number;
  rows: {
    id: string;
    name: string | null;
    position: string | null;
    city: string | null;
    created_at: string;
    points: number;
    applications: number;
    active_at: string | null;
  }[];
}

export interface Employers {
  funnel: Record<
    "registered" | "company" | "posted" | "applicants" | "answered" | "hired",
    number
  >;
  summary: Record<
    | "companies"
    | "active"
    | "silent"
    | "own_jobs"
    | "imported_jobs"
    | "applications"
    | "answered",
    number
  >;
  total: number;
  rows: {
    id: string;
    owner_id: string;
    name: string;
    city: string | null;
    created_at: string;
    verified: boolean;
    jobs: number;
    open: number;
    views: number;
    applications: number;
    answered: number;
    hours: number | null;
    hired: number;
    last_at: string | null;
  }[];
}

export interface Person {
  id: string;
  name: string | null;
  role: string | null;
  created_at: string;
  updated_at: string | null;
  position: string | null;
  city: string | null;
  locale: string | null;
  points: number;
  suspended: boolean;
  missing: string[];
  sign_in: string | null;
  telegram: boolean;
  counts: Record<
    "applications" | "bookmarks" | "searches" | "resume_views" | "jobs",
    number
  >;
  timeline: {
    at: string;
    kind: string;
    label: string | null;
    job_id: string | null;
  }[];
}

/** [now, added in the period, added in the period before] */
export type Growth = [number, number, number];
export interface Overview {
  seekers: Growth;
  resumes: Growth;
  resumes_ready: number;
  employers: Growth;
  companies: Growth;
  companies_owned: number;
  jobs: Growth;
  jobs_total: number;
  jobs_own: number;
  applications: Growth;
  hired: number;
  sectors: { name: string; companies: number; jobs: number }[];
  unsorted: number;
  feeds: (Labelled & { open: number })[];
}

export const DAY_METRICS = [
  "cash",
  "visits",
  "signups",
  "jobs",
  "applications",
] as const;
export type DayMetric = (typeof DAY_METRICS)[number];
export type CalendarDay = { d: string } & Record<DayMetric, number>;
export const dayMetricLabel: Record<DayMetric, string> = {
  cash: "Tushgan pul",
  visits: "Tashriflar",
  signups: "Yangi hisoblar",
  jobs: "Yangi vakansiyalar",
  applications: "Arizalar",
};

export interface MoneyRow {
  at: string;
  cash: boolean;
  service: string;
  item: string | null;
  provider: string;
  amount: number;
  payer: string | null;
  name: string | null;
  source: string;
  ref: string;
}
export interface Money {
  totals: {
    cash: number;
    prev: number;
    refunds: number;
    payments: number;
    payers: number;
    used: number;
    balance: number;
    bonus: number;
  };
  daily: DayPoint[];
  services: { service: string; cash: number; used: number; n: number }[];
  providers: Labelled[];
  sources: { source: string; amount: number; payers: number }[];
  payers: {
    id: string | null;
    name: string | null;
    amount: number;
    n: number;
    last_at: string;
    source: string;
  }[];
  total: number;
  rows: MoneyRow[];
}

export interface MarketRow {
  /** A trade, or "~Category" for the titles no trade matches. */
  trade: string;
  open: number;
  fresh: number;
  companies: number;
  views: number;
  applications: number;
  contacts: number;
  pay: number | null;
  pay_low: number | null;
  pay_high: number | null;
  paid: number;
  seekers: number;
  fresh_seekers: number;
  want: number | null;
}
export interface Market {
  open: number;
  views: number;
  seekers: number;
  unsorted: number;
  rows: MarketRow[];
  regions: {
    region: string;
    open: number;
    views: number;
    pay: number | null;
    seekers: number;
  }[];
  cells: { t: string; r: string; n: number }[];
  companies: Labelled[];
  untitled: Labelled[];
}

/** "~Construction" is what no trade matched, by category. */
export function tradeName(trade: string): string {
  if (!trade.startsWith("~")) return trade;
  const name = trade.slice(1);
  return `Boshqa: ${name ? categoryLabel("uz", { name }) : "kategoriyasiz"}`;
}

/** Below this many open vacancies a trade says nothing about the market. */
export const MARKET_MIN = 5;
export type MarketVerdict = "short" | "even" | "crowded" | "few";
/**
 * Whether people or vacancies are short, by how often one vacancy is looked at
 * next to the average of all of them. Counting people against vacancies would
 * say "short" everywhere: most vacancies are imported, the people are not.
 */
export function marketVerdict(
  row: Pick<MarketRow, "open" | "views" | "seekers">,
  all: Pick<Market, "open" | "views">,
): MarketVerdict {
  // Nobody can look at a vacancy that is not there.
  if (
    row.open < MARKET_MIN &&
    row.seekers >= MARKET_MIN &&
    row.seekers > row.open * 2
  )
    return "crowded";
  if (row.open < MARKET_MIN || all.open === 0 || all.views < all.open)
    return "few";
  const ratio = row.views / row.open / (all.views / all.open);
  return ratio < 0.6 ? "short" : ratio > 1.6 ? "crowded" : "even";
}
export const verdictLabel: Record<MarketVerdict, string> = {
  short: "Kadr yetishmaydi",
  even: "Muvozanatda",
  crowded: "Ish yetishmaydi",
  few: "Maʼlumot kam",
};

/** "12%" of a whole; "—" when there is nothing to divide by. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return "—";
  const p = (part / whole) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

/** The change against the period before, or null when that one was empty. */
export function change(now: number, before: number): string | null {
  if (before <= 0) return null;
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
}

/** "112,7" */
export const dec = (n: number) =>
  String(Math.round(n * 10) / 10).replace(".", ",");

/** "1,2 mln", "350 ming": for a calendar cell or a chart axis. */
export function shortNumber(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${dec(n / 1_000_000)} mln`;
  return Math.abs(n) >= 10_000
    ? `${Math.round(n / 1000)} ming`
    : groupNumber(n);
}

/** Hours as a person says them. */
export function waitText(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 1) return "1 soatdan kam";
  return hours < 48
    ? `${Math.round(hours)} soat`
    : `${Math.round(hours / 24)} kun`;
}

const pick = (table: Record<string, string>) => (key: string) =>
  table[key] ?? key;

export const serviceLabel = pick({
  topup: "Hamyon toʻldirish",
  vacancy: "Pullik vakansiya",
  promotion: "Reklama (TOP)",
  subscription: "Obuna",
  ai_interviews: "AI suhbat paketi",
});
export const providerLabel = pick({
  payme: "Payme",
  click: "Click",
  rahmat: "Karta (Rahmat)",
  manual: "Qoʻlda kiritilgan",
  hamyon: "Hamyondan",
});
const itemName = pick({
  featured: "Ajratib koʻrsatish",
  top_3: "TOP 3 kun",
  top_7: "TOP 7 kun",
  top_30: "TOP 30 kun",
  job_post: "Bitta eʼlon",
  tier_standard: "Standart",
  tier_brand: "Brend",
  tier_premium: "Premium",
  seeker_start: "Ish izlovchi · Start",
  seeker_plus: "Ish izlovchi · Plus",
  seeker_pro: "Ish izlovchi · Pro",
  employer_start: "Ish beruvchi · Start",
  employer_business: "Ish beruvchi · Business",
  employer_pro: "Ish beruvchi · Pro",
});
export const itemLabel = (row: Pick<MoneyRow, "service" | "item">) =>
  !row.item
    ? null
    : row.service === "ai_interviews"
      ? `${row.item} ta suhbat`
      : itemName(row.item);

export const deviceLabel = pick({
  mobile: "Telefon",
  tablet: "Planshet",
  desktop: "Kompyuter",
});
export const localeLabel = pick({
  uz: "Oʻzbekcha",
  ru: "Ruscha",
  en: "Inglizcha",
});
export const signInLabel = pick({
  google: "Google",
  phone: "Telefon (Telegram kod)",
  email: "Email",
  apple: "Apple",
});
export const roleLabel = pick({
  job_seeker: "Ish izlovchi",
  employer: "Ish beruvchi",
});
export const jobMissingLabel = pick({
  description: "Tavsif qisqa yoki yoʻq",
  salary: "Maosh koʻrsatilmagan",
  category: "Kategoriya tanlanmagan",
  map: "Xaritada joyi yoʻq",
  contact: "Aloqa maʼlumoti yoʻq",
});
export const resumeMissingLabel = pick({
  name: "Ism",
  position: "Lavozim",
  phone: "Telefon",
  summary: "Oʻzi haqida",
  experience: "Ish tajribasi",
  skills: "Koʻnikmalar",
});
export const applicationLabel = pick({
  submitted: "Yuborilgan",
  viewed: "Koʻrilgan",
  shortlisted: "Saralangan",
  interview: "Suhbat",
  offer: "Taklif",
  hired: "Ishga olingan",
  rejected: "Rad etilgan",
  withdrawn: "Qaytarib olingan",
});

const EVENTS: Record<string, string> = {
  signup: "Roʻyxatdan oʻtdi",
  bookmark: "Vakansiyani saqladi",
  saved_search: "Qidiruvni saqladi",
  resume_viewed: "Rezyumesini ish beruvchi koʻrdi",
  company: "Kompaniya ochdi",
  job_posted: "Vakansiya joyladi",
  applicant: "Vakansiyasiga ariza keldi",
};
export function timelineLabel(kind: string): string {
  if (kind.startsWith("application_"))
    return `Ariza: ${applicationLabel(kind.slice("application_".length)).toLowerCase()}`;
  return EVENTS[kind] ?? kind;
}
