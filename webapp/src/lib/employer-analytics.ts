/**
 * Vacancy analytics (0118 `employer_analytics`): types, the payload reader
 * and the totals the page shows. Pure, so the tests share it.
 */

export interface JobAnalytics {
  jobId: string;
  title: string;
  status: string;
  views: number;
  applications: number;
  interviews: number;
  hired: number;
}

export interface EmployerAnalytics {
  days: number;
  jobs: JobAnalytics[];
  daily: { day: string; views: number; applications: number }[];
}

/** Pure reader of the `employer_analytics` payload (tested). */
export function readEmployerAnalytics(raw: unknown): EmployerAnalytics {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : []) as Record<string, unknown>[];
  return {
    days: num(o.days) || 30,
    jobs: list(o.jobs).map((j) => ({
      jobId: String(j.job_id ?? ""),
      title: String(j.title ?? ""),
      status: String(j.status ?? "open"),
      views: num(j.views),
      applications: num(j.applications),
      interviews: num(j.interviews),
      hired: num(j.hired),
    })),
    daily: list(o.daily).map((d) => ({
      day: String(d.day ?? ""),
      views: num(d.views),
      applications: num(d.applications),
    })),
  };
}

/** Sums over the window, and applications per 100 views (null without views). */
export function analyticsTotals(a: EmployerAnalytics): {
  views: number;
  applications: number;
  interviews: number;
  hired: number;
  conversion: number | null;
} {
  const sum = (k: "views" | "applications" | "interviews" | "hired") =>
    a.jobs.reduce((n, j) => n + j[k], 0);
  const views = sum("views");
  const applications = sum("applications");
  return {
    views,
    applications,
    interviews: sum("interviews"),
    hired: sum("hired"),
    conversion:
      views > 0 ? Math.round((applications / views) * 1000) / 10 : null,
  };
}
