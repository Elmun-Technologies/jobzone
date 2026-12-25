import { compactMillions, mlnLabel, uzsLabel } from "@/lib/format";

import type { Job } from "@/lib/data/types";

/** What such work usually pays a month, for a vacancy that does not say
 * (0160). An estimate from other employers' vacancies, never the employer's
 * word: it is always shown next to "negotiable", not instead of it, and never
 * goes into titles or structured data. */
export interface PayEstimate {
  low: number;
  high: number;
  /** How many employers it is based on. */
  employers: number;
  /** From the vacancy's own region, not the whole country. */
  local: boolean;
}

export function toPayEstimate(
  row: Record<string, unknown>,
): PayEstimate | null {
  const low = Number(row.low);
  const high = Number(row.high);
  const employers = Number(row.employers);
  return low > 0 && high >= low && employers > 0
    ? { low, high, employers, local: row.local === true }
    : null;
}

/** "4 – 6 mln soʻm", one figure when both ends are the same. */
export function payEstimateText(e: PayEstimate, locale?: string): string {
  const low = compactMillions(e.low, locale);
  const high = compactMillions(e.high, locale);
  return `${low === high ? low : `${low} – ${high}`} ${mlnLabel(locale)} ${uzsLabel(locale)}`;
}

/** An imported advert that did not name its employer is filed under the
 * channel it came from; the channel is not the employer. */
export const isUnnamedEmployer = (
  job: Pick<Job, "companyName" | "sourceName">,
): boolean => Boolean(job.sourceName) && job.companyName === job.sourceName;

/** The letter in place of a logo. */
export const employerInitial = (
  job: Pick<Job, "companyName" | "sourceName" | "title">,
): string =>
  (isUnnamedEmployer(job) ? job.title : job.companyName)
    .trim()
    .charAt(0)
    .toUpperCase();
