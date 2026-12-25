/** Shapes and wording of the statistics section (/admin/analytics, 0153).
 * Pure: pages and tests share it. */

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

export const PERIODS = [1, 7, 30, 90] as const;
export function periodOf(raw: string | undefined): number {
  const n = Number(raw);
  return PERIODS.includes(n as (typeof PERIODS)[number]) ? n : 30;
}
export const periodLabel = (days: number) =>
  days === 1 ? "Bugun" : `${days} kun`;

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
