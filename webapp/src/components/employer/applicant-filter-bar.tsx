import { Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import {
  APPLICANT_FILTERS,
  applicantViewQuery,
  toggleFilter,
  type ApplicantFilter,
  type ApplicantView,
} from "@/lib/applicant-filters";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";

const LABEL: Record<ApplicantFilter, string> = {
  verified: "filterVerified",
  exp: "filterExp",
  cert: "filterCert",
};

const chip =
  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors";
const off = "border-border bg-card text-foreground hover:border-primary";
const on = "border-primary bg-accent text-accent-foreground";

/**
 * Filter chips and the screening sort over a job's applicants (0117). The
 * database decides what the plan includes: `filters` / `sort` false render
 * the chips locked, linking to the employer plans.
 */
export async function ApplicantFilterBar({
  basePath,
  view,
  filtersAvailable,
  sortAvailable,
  hasQuestions,
}: {
  basePath: string;
  view: ApplicantView;
  filtersAvailable: boolean;
  sortAvailable: boolean;
  hasQuestions: boolean;
}) {
  const t = await getTranslations("employer");
  const locked = !filtersAvailable;

  return (
    <div className="mb-6" aria-label={t("filtersLabel")} role="group">
      <div className="flex flex-wrap gap-2">
        {APPLICANT_FILTERS.map((key) =>
          locked ? (
            <span
              key={key}
              className={cn(chip, off, "text-muted-foreground cursor-default")}
            >
              <Lock className="size-3.5" aria-hidden />
              {t(LABEL[key])}
            </span>
          ) : (
            <Link
              key={key}
              href={`${basePath}${applicantViewQuery(toggleFilter(view, key))}`}
              aria-pressed={view.filters.includes(key)}
              className={cn(chip, view.filters.includes(key) ? on : off)}
            >
              {t(LABEL[key])}
            </Link>
          ),
        )}
        {hasQuestions ? (
          sortAvailable ? (
            <Link
              href={`${basePath}${applicantViewQuery({
                ...view,
                screeningSort: !view.screeningSort,
              })}`}
              aria-pressed={view.screeningSort}
              className={cn(chip, view.screeningSort ? on : off)}
            >
              {t("sortScreening")}
            </Link>
          ) : (
            <span
              className={cn(chip, off, "text-muted-foreground cursor-default")}
            >
              <Lock className="size-3.5" aria-hidden />
              {t("sortScreening")}
            </span>
          )
        ) : null}
      </div>
      {locked || (hasQuestions && !sortAvailable) ? (
        <Link
          href={EMPLOYER_PLANS_HREF}
          className="text-primary-ink mt-2 inline-block text-sm font-medium hover:underline"
        >
          {t("filtersLocked")} →
        </Link>
      ) : null}
    </div>
  );
}
