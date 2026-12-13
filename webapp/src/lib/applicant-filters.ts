/**
 * Employer applicant filters and the screening sort (0117). The facets come
 * from `job_applicant_facets(job)`, which the database gives only on a plan
 * with `applicant_filters` (the screening score only with
 * `screening_autosort`). Pure, so the page and the tests share it.
 */

export const APPLICANT_FILTERS = ["verified", "exp", "cert"] as const;
export type ApplicantFilter = (typeof APPLICANT_FILTERS)[number];

export interface ApplicantFacet {
  applicationId: string;
  workerVerified: boolean;
  experienceCount: number;
  experienceLevel: string | null;
  certificateCount: number;
  /** Null without `screening_autosort`. */
  screeningScore: number | null;
}

export interface ApplicantView {
  filters: ApplicantFilter[];
  screeningSort: boolean;
}

/** Reads `?f=verified,exp&sort=screening` defensively. */
export function readApplicantView(sp: {
  f?: string | string[];
  sort?: string | string[];
}): ApplicantView {
  const f = Array.isArray(sp.f) ? sp.f.join(",") : (sp.f ?? "");
  const filters = APPLICANT_FILTERS.filter((k) => f.split(",").includes(k));
  const sort = Array.isArray(sp.sort) ? sp.sort[0] : sp.sort;
  return { filters, screeningSort: sort === "screening" };
}

/** The query string for a view, toggling one filter or the sort. */
export function applicantViewQuery(view: ApplicantView): string {
  const sp = new URLSearchParams();
  if (view.filters.length) sp.set("f", view.filters.join(","));
  if (view.screeningSort) sp.set("sort", "screening");
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export function toggleFilter(
  view: ApplicantView,
  key: ApplicantFilter,
): ApplicantView {
  const on = view.filters.includes(key);
  return {
    ...view,
    filters: on
      ? view.filters.filter((k) => k !== key)
      : APPLICANT_FILTERS.filter((k) => k === key || view.filters.includes(k)),
  };
}

function hasExperience(f: ApplicantFacet): boolean {
  return (
    f.experienceCount > 0 ||
    (f.experienceLevel !== null && f.experienceLevel !== "none")
  );
}

function passes(f: ApplicantFacet, filter: ApplicantFilter): boolean {
  switch (filter) {
    case "verified":
      return f.workerVerified;
    case "exp":
      return hasExperience(f);
    case "cert":
      return f.certificateCount > 0;
  }
}

/**
 * Applies the view to a list already in the database's order (priority, then
 * newest). Without facets (no plan) the list is returned as it is. The
 * screening sort is stable, so ties keep that order.
 */
export function applyApplicantView<T extends { applicationId: string }>(
  list: T[],
  facets: Map<string, ApplicantFacet> | null,
  view: ApplicantView,
): T[] {
  if (!facets) return list;
  let out = list.filter((a) => {
    const f = facets.get(a.applicationId);
    if (!f) return view.filters.length === 0;
    return view.filters.every((k) => passes(f, k));
  });
  if (view.screeningSort) {
    const score = (a: T) => facets.get(a.applicationId)?.screeningScore ?? -1;
    out = out
      .map((a, i) => ({ a, i }))
      .sort((x, y) => score(y.a) - score(x.a) || x.i - y.i)
      .map((x) => x.a);
  }
  return out;
}
