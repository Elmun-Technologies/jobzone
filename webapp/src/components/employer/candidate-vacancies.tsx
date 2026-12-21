import { ArrowRight, MapPin, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { HuntVacancy } from "@/lib/data/employer-applicants";

/** One direct, locale-aware link per vacancy. The active list stays usable
 * without JavaScript and never prefetches other vacancies' candidate data. */
export async function CandidateVacancies({
  vacancies,
}: {
  vacancies: HuntVacancy[];
}) {
  const t = await getTranslations("employer");
  return (
    <section
      aria-labelledby="hunt-heading"
      className="border-border bg-card mb-8 rounded-3xl border p-4 sm:p-6"
    >
      <div className="flex items-center gap-3">
        <span className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
          <Search aria-hidden className="size-5" />
        </span>
        <h2
          id="hunt-heading"
          className="text-foreground text-xl font-semibold tracking-tight"
        >
          {t("hunt.find")}
        </h2>
      </div>
      <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
        {t(vacancies.length ? "hunt.choose" : "hunt.openOnly")}
      </p>
      {vacancies.length ? (
        <ul className="divide-border border-border mt-4 max-h-64 divide-y overflow-y-auto border-t">
          {vacancies.map(({ id, title, workplace }) => (
            <li key={id}>
              <Link
                href={`/employer/jobs/${id}/matches`}
                prefetch={false}
                className="group hover:bg-muted focus-visible:ring-ring flex items-center justify-between gap-3 rounded-xl px-2 py-3 focus-visible:ring-2 focus-visible:ring-inset"
              >
                <span className="min-w-0">
                  <span className="text-foreground block font-semibold wrap-anywhere">
                    {title}
                  </span>
                  {workplace && (
                    <span className="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm">
                      <MapPin aria-hidden className="size-3.5 shrink-0" />
                      {workplace}
                    </span>
                  )}
                </span>
                <ArrowRight
                  className="text-primary-ink size-5 shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link
          href="/employer/jobs/new"
          className={buttonVariants({ variant: "primary", className: "mt-4" })}
        >
          {t("postJob")}
        </Link>
      )}
    </section>
  );
}
