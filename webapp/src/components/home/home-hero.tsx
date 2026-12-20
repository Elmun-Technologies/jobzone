import { ArrowUpRight, MapPin, Search } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import { AnimatedSearchInput } from "@/components/ui/animated-search-input";
import { CountUp } from "@/components/ui/count-up";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import {
  groupNumber,
  keepFiguresTogether,
  locationText,
  salaryText,
} from "@/lib/format";
import type { FreshStat } from "@/lib/home-stats";
import { placeLabel } from "@/lib/place-label";
import { cn } from "@/lib/utils";
import { UZ_REGIONS } from "@/lib/uz-regions";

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
  fresh,
  latest,
}: {
  locale: string;
  total: number;
  /** The second figure (pickFreshStat); null shows none. */
  fresh: FreshStat | null;
  latest: Job[];
}) {
  const t = await getTranslations("home");
  const tj = await getTranslations("jobs");
  const tc = await getTranslations("common");
  const examples = tc.raw("searchExamples") as string[];

  const stats = [
    total > 0 ? { value: groupNumber(total), label: t("statJobs") } : null,
    fresh
      ? {
          value:
            fresh.kind === "today"
              ? `+${groupNumber(fresh.value)}`
              : groupNumber(fresh.value),
          label: t(
            fresh.kind === "today"
              ? "statToday"
              : fresh.kind === "companies"
                ? "statCompanies"
                : "statRegions",
          ),
        }
      : null,
    { value: t("statFreeValue"), label: t("statFree") },
  ].filter((s): s is { value: string; label: string } => s !== null);

  return (
    <section className="px-2 pt-2 sm:px-4 sm:pt-3">
      <div className="dark bg-ink text-foreground relative isolate mx-auto w-full max-w-[96rem] overflow-hidden rounded-[2rem] sm:rounded-[2.5rem]">
        {/* One cinematic photo — a crew on a build site at dusk — graded into
            the canvas from the left and the bottom, where the type sits. */}
        <Image
          src="/images/hero/crew-dusk.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover object-[70%_30%]"
        />
        <div
          aria-hidden
          className="from-background via-background/80 lg:via-background/70 absolute inset-0 -z-10 bg-gradient-to-t to-black/10 lg:bg-gradient-to-r lg:to-transparent"
        />
        <div
          aria-hidden
          className="from-background absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t to-transparent"
        />

        <div className="grid min-h-[min(46rem,calc(100svh-5rem))] gap-8 p-6 pt-40 sm:p-10 sm:pt-48 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:p-14 lg:pt-14">
          {/* min-w-0: the swipeable chip row below is w-max — without it the
              column (and the page) grows to the row's width on phones. */}
          <div className="flex min-w-0 flex-col justify-end">
            <span className="text-foreground/80 inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-sm font-medium backdrop-blur">
              <span className="relative flex size-2">
                <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
                <span className="bg-primary relative inline-flex size-2 rounded-full" />
              </span>
              {t("heroEyebrow")}
            </span>

            <h1 className="text-foreground mt-6 text-[clamp(2.75rem,6.6vw,6rem)] leading-[0.98] font-light tracking-[-0.05em] text-balance">
              {t("heroTitle")}{" "}
              <span className="text-primary-ink">{t("heroTitleAccent")}</span>
            </h1>

            <p className="text-foreground/70 mt-6 max-w-xl text-lg text-pretty">
              {t("heroSubtitle")}
            </p>

            <form
              action={`/${locale}/jobs`}
              className="mt-8 flex flex-col gap-2 rounded-[1.75rem] border border-white/10 bg-black/45 p-2 backdrop-blur-xl sm:flex-row sm:items-center sm:rounded-full"
            >
              <label className="flex flex-1 items-center gap-2 px-3">
                <Search className="text-foreground/60 size-5 shrink-0" />
                <AnimatedSearchInput
                  name="q"
                  examples={examples}
                  ariaLabel={t("searchPlaceholder")}
                  className="text-foreground placeholder:text-foreground/50 h-12 w-full bg-transparent text-base outline-none"
                />
              </label>
              {/* Below 400px the region and the button stack: side by side
                  the region name was cut to "Barc…". */}
              <div className="flex flex-col gap-2 min-[400px]:flex-row min-[400px]:items-center">
                <label className="bg-muted flex h-12 min-w-0 flex-1 items-center gap-1.5 rounded-full pl-4 sm:flex-none">
                  <MapPin className="text-muted-foreground size-4 shrink-0" />
                  {/* The 14 regions, the same list and the same `region`
                      parameter as the /jobs Hudud filter — not the hundreds
                      of raw city strings imported vacancies carry. */}
                  <select
                    name="region"
                    defaultValue=""
                    aria-label={t("allRegions")}
                    className="h-12 w-full min-w-0 truncate bg-transparent pr-3 text-sm outline-none min-[400px]:max-w-[11rem]"
                  >
                    <option value="">{t("allRegions")}</option>
                    {UZ_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {placeLabel(locale, r).name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="submit"
                  className={cn(
                    buttonVariants({ variant: "primary", size: "lg" }),
                    "shrink-0 px-7",
                  )}
                >
                  {t("searchCta")}
                </button>
              </div>
            </form>

            {/* One swipeable row on phones, wrapping from sm. */}
            <nav
              aria-label={t("quickLabel")}
              className="-mx-6 mt-4 [scrollbar-width:none] overflow-x-auto px-6 sm:mx-0 sm:overflow-visible sm:px-0"
            >
              <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
                {QUICK.map((q) => (
                  <li key={q.key}>
                    <Link
                      href={q.href}
                      className="text-foreground hover:bg-primary hover:text-primary-foreground inline-flex h-9 items-center rounded-full border border-white/12 bg-black/30 px-4 text-sm font-medium whitespace-nowrap backdrop-blur transition-colors"
                    >
                      {t(`quick.${q.key}`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12">
              {stats.map((s, i) => (
                // Label first in the markup (dt before dd), value first on
                // screen — the big number is what the eye should land on.
                <div key={s.label} className="flex flex-col-reverse">
                  <dt className="text-foreground/60 mt-1 text-sm">{s.label}</dt>
                  <dd className="text-foreground text-4xl font-light tracking-[-0.04em] sm:text-5xl">
                    {i === 0 && total > 0 ? <CountUp value={total} /> : s.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {latest.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-2 lg:mb-1">
              <span className="text-foreground mb-1 inline-flex w-fit items-center gap-2 rounded-full bg-black/40 px-3 py-1 text-xs font-semibold tracking-wide uppercase backdrop-blur">
                <span className="bg-primary size-1.5 rounded-full" />
                {t("liveLabel")}
              </span>
              {latest.map((job) => {
                const perKey = `per.${job.salaryPeriod}`;
                const salary = salaryText(
                  job,
                  tj.has(perKey) ? tj(perKey) : null,
                  locale,
                );
                return (
                  <Link
                    key={job.id}
                    href={`/jobs/${job.id}`}
                    className="group bg-card/80 hover:bg-card flex items-center gap-3 rounded-2xl border border-white/5 p-3 backdrop-blur-xl transition-colors"
                  >
                    <span className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold">
                      {job.companyName.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="text-foreground block truncate text-sm font-semibold">
                        {job.title}
                      </span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {[job.companyName, locationText(job)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="text-foreground mt-0.5 block text-sm font-bold sm:hidden">
                        {salary
                          ? keepFiguresTogether(salary)
                          : tj("negotiable")}
                      </span>
                    </span>
                    <span className="text-foreground hidden shrink-0 text-right text-sm font-bold sm:block">
                      {salary ?? tj("negotiable")}
                    </span>
                    <span className="bg-muted group-hover:bg-primary group-hover:text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full transition-colors">
                      <ArrowUpRight className="size-4" />
                    </span>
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
