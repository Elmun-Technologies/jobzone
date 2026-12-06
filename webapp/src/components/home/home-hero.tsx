import { ArrowUpRight, MapPin, Search } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import { AnimatedSearchInput } from "@/components/ui/animated-search-input";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import { groupNumber, keepFiguresTogether, salaryText } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The quick picks under the search — each one a real /jobs filter. */
const QUICK = [
  { key: "noExperience", href: "/jobs?experienceLevel=entry" },
  { key: "partTime", href: "/jobs?jobType=part_time" },
  { key: "formal", href: "/jobs?formal=1" },
  { key: "women", href: "/jobs?women=1" },
  { key: "night", href: "/jobs?night=1" },
  { key: "rotational", href: "/jobs?jobType=rotational" },
] as const;

/**
 * The first screen: what this is (a job site), the search, and proof that it
 * is alive — the live open-vacancy count and the newest postings over a
 * photo of people at work. Every number comes from the feed; a number that
 * is zero is not shown rather than shown as "0 vacancies".
 */
export async function HomeHero({
  locale,
  total,
  today,
  latest,
  regions,
}: {
  locale: string;
  total: number;
  today: number;
  latest: Job[];
  regions: string[];
}) {
  const t = await getTranslations("home");
  const tj = await getTranslations("jobs");
  const tc = await getTranslations("common");
  const examples = tc.raw("searchExamples") as string[];

  const stats = [
    total > 0 ? { value: groupNumber(total), label: t("statJobs") } : null,
    today > 0
      ? { value: `+${groupNumber(today)}`, label: t("statToday") }
      : null,
    { value: t("statFreeValue"), label: t("statFree") },
  ].filter((s): s is { value: string; label: string } => s !== null);

  return (
    <section className="px-2 pt-2 sm:px-4 sm:pt-3">
      <div className="mx-auto grid w-full max-w-7xl gap-2 sm:gap-3 lg:grid-cols-[1.4fr_1fr]">
        {/* min-w-0: a grid item's automatic minimum is its min-content
            width, and the swipeable chip row below is w-max — without it the
            whole column (and the page) grows to the row's width on phones. */}
        <div className="bg-card flex min-w-0 flex-col rounded-[2rem] p-6 sm:p-10 lg:p-14">
          <span className="text-muted-foreground inline-flex w-fit items-center gap-2 text-sm font-medium">
            <span className="relative flex size-2">
              <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
              <span className="bg-ink relative inline-flex size-2 rounded-full" />
            </span>
            {t("heroEyebrow")}
          </span>

          <h1 className="text-foreground mt-6 text-[clamp(2.75rem,6.2vw,5.25rem)] leading-[1] font-semibold tracking-[-0.045em] text-balance">
            {t("heroTitle")}{" "}
            {/* A marker stroke under the lower half of the words, not a filled
                box: a full-height fill on a wrapped line overlaps the line
                above it at this leading. */}
            <span className="bg-[linear-gradient(transparent_58%,var(--primary)_58%,var(--primary)_92%,transparent_92%)] [box-decoration-break:clone]">
              {t("heroTitleAccent")}
            </span>
          </h1>

          <p className="text-muted-foreground mt-6 max-w-xl text-lg text-pretty">
            {t("heroSubtitle")}
          </p>

          <form
            action={`/${locale}/jobs`}
            className="bg-muted mt-8 flex flex-col gap-2 rounded-[1.75rem] p-2 sm:flex-row sm:items-center sm:rounded-full"
          >
            <label className="flex flex-1 items-center gap-2 px-3">
              <Search className="text-muted-foreground size-5 shrink-0" />
              <AnimatedSearchInput
                name="q"
                examples={examples}
                ariaLabel={t("searchPlaceholder")}
                className="text-foreground placeholder:text-muted-foreground h-12 w-full bg-transparent text-base outline-none"
              />
            </label>
            {/* Below 400px the region and the button stack: side by side
                the region name was cut to "Barc…". */}
            <div className="flex flex-col gap-2 min-[400px]:flex-row min-[400px]:items-center">
              <label className="bg-card flex h-12 min-w-0 flex-1 items-center gap-1.5 rounded-full pl-4 sm:flex-none">
                <MapPin className="text-muted-foreground size-4 shrink-0" />
                <select
                  name="city"
                  defaultValue=""
                  aria-label={t("allRegions")}
                  className="h-12 w-full min-w-0 truncate bg-transparent pr-3 text-sm outline-none min-[400px]:max-w-[11rem]"
                >
                  <option value="">{t("allRegions")}</option>
                  {regions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className={cn(
                  buttonVariants({ variant: "ink", size: "lg" }),
                  "shrink-0 px-6",
                )}
              >
                {t("searchCta")}
              </button>
            </div>
          </form>

          {/* One swipeable row on phones (three wrapped rows pushed the
              stats off the first screen), wrapping from sm. */}
          <nav
            aria-label={t("quickLabel")}
            className="-mx-6 mt-4 [scrollbar-width:none] overflow-x-auto px-6 sm:mx-0 sm:overflow-visible sm:px-0"
          >
            <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
              {QUICK.map((q) => (
                <li key={q.key}>
                  <Link
                    href={q.href}
                    className="border-border text-foreground hover:bg-ink hover:text-ink-foreground inline-flex h-9 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors"
                  >
                    {t(`quick.${q.key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div aria-hidden className="min-h-10 flex-1" />
          <dl className="border-border grid grid-cols-2 gap-x-6 gap-y-5 border-t pt-8 sm:grid-cols-3">
            {stats.map((s) => (
              // Label first in the markup (dt before dd), value first on
              // screen — the big number is what the eye should land on.
              <div key={s.label} className="flex flex-col-reverse">
                <dt className="text-muted-foreground mt-1 text-sm">
                  {s.label}
                </dt>
                <dd className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="bg-ink relative isolate flex min-h-[26rem] min-w-0 flex-col justify-end overflow-hidden rounded-[2rem] p-3 sm:p-4">
          <Image
            src="/images/jobs/chef.webp"
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="-z-20 object-cover"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
          />
          {latest.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="text-ink-foreground mb-1 inline-flex w-fit items-center gap-2 rounded-full bg-black/40 px-3 py-1 text-xs font-semibold tracking-wide uppercase backdrop-blur">
                <span className="bg-primary size-1.5 rounded-full" />
                {t("liveLabel")}
              </span>
              {latest.map((job) => {
                const perKey = `per.${job.salaryPeriod}`;
                const salary = salaryText(
                  job,
                  tj.has(perKey) ? tj(perKey) : null,
                );
                return (
                  <Link
                    key={job.id}
                    href={`/jobs/${job.id}`}
                    className="group bg-card/95 flex items-center gap-3 rounded-2xl p-3 backdrop-blur transition-colors hover:bg-white"
                  >
                    <span className="bg-muted text-foreground flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold">
                      {job.companyName.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground block truncate text-sm font-semibold">
                        {job.title}
                      </span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {[job.companyName, job.city]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {/* Phones: the salary under the title, so neither is
                          cut to a few letters. */}
                      <span className="text-foreground mt-0.5 block text-sm font-bold sm:hidden">
                        {salary
                          ? keepFiguresTogether(salary)
                          : tj("negotiable")}
                      </span>
                    </span>
                    <span className="text-foreground hidden shrink-0 text-right text-sm font-bold sm:block">
                      {salary ?? tj("negotiable")}
                    </span>
                    <ArrowUpRight className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-colors" />
                  </Link>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
