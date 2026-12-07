/**
 * How an applicant's résumé lines up with what the vacancy asks for — only
 * the requirements the employer actually set, compared with what the
 * candidate actually wrote. Nothing is inferred: a requirement the résumé is
 * silent on counts as not met, and one the vacancy does not set is not shown.
 *
 * The app's `requirementMatch` (lib/features/employer/domain/
 * requirement_match.dart) is the same rule, so both clients agree.
 */

export interface MatchJob {
  skills: string[];
  languages: { code: string }[];
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
}

export interface MatchCandidate {
  skills: string[];
  /** language code → level; "none" means not spoken. */
  languages: Record<string, string>;
  desiredPayMin: number | null;
  desiredPayCurrency: string;
}

export type MatchRow =
  | { key: "skills"; met: boolean; have: number; need: number }
  | {
      key: "languages";
      met: boolean;
      have: number;
      need: number;
      missing: string[];
    }
  | { key: "pay"; met: boolean; want: number; offer: number; currency: string };

export interface RequirementMatch {
  rows: MatchRow[];
  met: number;
  total: number;
}

const norm = (s: string) => s.trim().toLowerCase();

export function requirementMatch(
  job: MatchJob,
  cand: MatchCandidate,
): RequirementMatch {
  const rows: MatchRow[] = [];

  const need = [...new Set(job.skills.map(norm).filter(Boolean))];
  if (need.length > 0) {
    const has = new Set(cand.skills.map(norm));
    const have = need.filter((s) => has.has(s)).length;
    rows.push({
      key: "skills",
      met: have === need.length,
      have,
      need: need.length,
    });
  }

  const codes = [
    ...new Set(job.languages.map((l) => norm(l.code)).filter(Boolean)),
  ];
  if (codes.length > 0) {
    const spoken = new Set(
      Object.entries(cand.languages)
        .filter(([, level]) => level && level !== "none")
        .map(([code]) => norm(code)),
    );
    const missing = codes.filter((c) => !spoken.has(c));
    rows.push({
      key: "languages",
      met: missing.length === 0,
      have: codes.length - missing.length,
      need: codes.length,
      missing,
    });
  }

  // Pay is comparable only in one currency; the top of the offered range is
  // what the expectation must fit under.
  const offer = job.salaryMax ?? job.salaryMin;
  if (
    offer != null &&
    offer > 0 &&
    cand.desiredPayMin != null &&
    cand.desiredPayMin > 0 &&
    norm(job.currency) === norm(cand.desiredPayCurrency)
  ) {
    rows.push({
      key: "pay",
      met: cand.desiredPayMin <= offer,
      want: cand.desiredPayMin,
      offer,
      currency: job.currency,
    });
  }

  return { rows, met: rows.filter((r) => r.met).length, total: rows.length };
}
