import type { Job } from "@/lib/data/types";
import { foldJobSearch } from "@/lib/search-term";
import { formatJobLocation } from "@/lib/job-location";

/** Groups digits with regular spaces: 2500000 -> "2 500 000". */
function groupDigits(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/**
 * The som's name in the reader's language: "so'm" (uz), "сум" (ru), "UZS"
 * (en). A Russian page that wrote "so'm" read as a typo to its audience.
 */
export function uzsLabel(locale?: string): string {
  return locale === "ru" ? "сум" : locale === "en" ? "UZS" : "soʻm";
}

/** "mln" / "млн" — the million abbreviation for compact amounts. */
export function mlnLabel(locale?: string): string {
  return locale === "ru" ? "млн" : "mln";
}

/** One decimal for small millions, with the locale's decimal mark. */
function compactMillions(n: number, locale?: string): string {
  const mln = n / 1_000_000;
  const v = (mln < 10 ? Math.round(mln * 10) / 10 : Math.round(mln)).toString();
  return locale === "en" ? v : v.replace(".", ",");
}

function currencyLabel(currency: string, locale?: string): string {
  switch (currency.toUpperCase()) {
    case "UZS":
      return uzsLabel(locale);
    case "USD":
      return "$";
    default:
      return currency;
  }
}

/**
 * Human salary string, e.g. "2 500 000 - 4 000 000 so'm" or "$2 500+".
 * Returns null when no salary is set (caller shows "Negotiable").
 *
 * Pass [perLabel] — the localized `jobs.per.<period>` string — to have a
 * non-monthly period appended: "25 000 so'm / soatiga". The period was
 * collected on the post form and then never rendered anywhere, so an hourly
 * 25 000 was indistinguishable from a monthly 25 000 on every card and job
 * page. Monthly stays bare: it is the market default and the suffix on every
 * listing would be noise that hides the exceptions.
 */
export function salaryText(
  job: Job,
  perLabel?: string | null,
  locale?: string,
): string | null {
  const { salaryMin: min, salaryMax: max, currency } = job;
  if (min == null && max == null) return null;
  const cur = currencyLabel(currency, locale);
  const isUsd = currency.toUpperCase() === "USD";
  const fmt = (n: number) =>
    isUsd ? `${cur}${groupDigits(n)}` : groupDigits(n);
  let amount: string;
  // Same both ends ("200 000 - 200 000"): one figure.
  if (min != null && max != null && min === max) amount = fmt(min);
  else if (min != null && max != null) amount = `${fmt(min)} - ${fmt(max)}`;
  else if (min != null) amount = `${fmt(min)}+`;
  else amount = `${fmt(max!)}`;
  const withCurrency = isUsd ? amount : `${amount} ${cur}`;
  return perLabel && job.salaryPeriod && job.salaryPeriod !== "month"
    ? `${withCurrency} / ${perLabel}`
    : withCurrency;
}

/**
 * ISO date -> "20.06.2026" as the Tashkent (UTC+5) calendar day. Shifts by the
 * fixed offset before reading UTC parts — matches tashkentClock/tashkentDay so
 * a date never disagrees with the time or the "Bugun/Kecha" label shown beside
 * it (a raw-UTC read is a day behind for 19:00–23:59 UTC). Deterministic on
 * server and client (no runtime timezone → no hydration mismatch).
 */
export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + TASHKENT_OFFSET_MS);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getUTCFullYear()}`;
}

/** Preserve the posted city. A listing with only administrative fields
 * can still show a useful district and region on its cards. */
export function locationText(
  job: Pick<Job, "city" | "country" | "region" | "district">,
): string {
  const city = formatJobLocation(job.city, job.country);
  if (city) return city;
  const district = formatJobLocation(job.district, null);
  const region = formatJobLocation(job.region, null);
  if (district && region && foldJobSearch(district) !== foldJobSearch(region))
    return `${district}, ${region}`;
  return district || region;
}

// Uzbekistan is a fixed UTC+5 offset with no DST, so formatting against it is
// deterministic on both server and client (avoids hydration mismatches that a
// runtime-local timezone would cause).
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FRESH_MS = 2 * 60 * 60 * 1000;

/** "HH:mm" wall-clock in Tashkent (UTC+5). Deterministic across environments. */
export function tashkentClock(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + TASHKENT_OFFSET_MS);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/** Tashkent calendar-day index (whole days since epoch in UTC+5). */
function tashkentDay(ms: number): number {
  return Math.floor((ms + TASHKENT_OFFSET_MS) / DAY_MS);
}

export interface PostedInfo {
  /** Posted within the last 2 hours → eligible for a "just posted" badge. */
  fresh: boolean;
  /** Calendar days ago in Tashkent time: 0 today, 1 yesterday, n older. */
  dayOffset: number;
  /** "HH:mm" wall-clock the job was posted, Tashkent time. */
  clock: string;
}

/**
 * Freshness descriptor for a posting time, relative to [nowMs]. The caller
 * turns this into localized copy ("Just posted" / "Today 18:29" / "5d ago").
 * All arithmetic is epoch- or fixed-offset-based so it is hydration-safe.
 */
export function postedInfo(
  iso: string | null,
  nowMs: number,
): PostedInfo | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const age = nowMs - t;
  return {
    fresh: age >= 0 && age < FRESH_MS,
    dayOffset: Math.max(0, tashkentDay(nowMs) - tashkentDay(t)),
    clock: tashkentClock(iso),
  };
}

/** Groups an integer with regular spaces for display: 8913 -> "8 913". */
/**
 * For display where a long salary may have to wrap: the spaces inside a
 * number ("7 000 000") and the one before its currency ("000 so'm") become
 * no-break spaces, so a narrow card breaks the line only between the two
 * ends of a range, never in the middle of a figure.
 */
export function keepFiguresTogether(text: string): string {
  return text
    .replace(/(\d) (?=\d)/g, "$1\u00a0")
    .replace(/(\d) (?=[^\d\s\-–/])/g, "$1\u00a0");
}

export function groupNumber(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/**
 * Compact UZS salary-range label — "3,5 – 5,7 mln so'm". Used on the
 * landing "quick facts" strip, where fitting the range on one line
 * matters more than absolute precision.
 */
export function salaryRangeUzsText(
  low: number,
  high: number,
  locale?: string,
): string {
  return `${compactMillions(low, locale)} – ${compactMillions(high, locale)} ${mlnLabel(locale)} ${uzsLabel(locale)}`;
}

/**
 * Compact salary for a map marker: "4 mln" / "4,2 mln" (UZS) or "$1.5k" (USD);
 * null when no salary is set. Uses the upper bound (or the min if that's all).
 */
export function salaryPill(job: Job, locale?: string): string | null {
  const top = job.salaryMax ?? job.salaryMin;
  if (top == null) return null;
  if (job.currency.toUpperCase() === "USD") {
    if (top >= 1000) {
      const k = top / 1000;
      return `$${(k < 10 ? Math.round(k * 10) / 10 : Math.round(k))
        .toString()
        .replace(".", ",")}k`;
    }
    return `$${Math.round(top)}`;
  }
  if (top >= 1_000_000) {
    return `${compactMillions(top, locale)} ${mlnLabel(locale)}`;
  }
  return groupNumber(top);
}

/** Work-schedule pattern -> short label ("6/1", "2/2"); null for custom/unknown. */
export function schedulePatternLabel(p: string | null): string | null {
  switch (p) {
    case "6_1":
      return "6/1";
    case "5_2":
      return "5/2";
    case "4_4":
      return "4/4";
    case "2_2":
      return "2/2";
    default:
      return null;
  }
}

/** Distance for a map pin: "750 m" under 1 km, else "1,2 km" (comma decimal). */
export function formatDistanceMeters(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0).replace(".", ",")} km`;
}
