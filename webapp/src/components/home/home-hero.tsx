import { MapPin } from "lucide-react";

import { DiscoveryScene, HeroPicks } from "./discovery-picks";
import { getTranslations } from "next-intl/server";

import { LocalAreaPicker } from "@/components/geo/local-area-picker";
import { HomeSearch } from "@/components/home/home-search";
import type { CategoryWithCount } from "@/lib/data/categories";
import { CountUp } from "@/components/ui/count-up";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import { groupNumber } from "@/lib/format";
import type { FreshStat } from "@/lib/home-stats";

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
  total,
  fresh,
  latest,
  categories,
}: {
  total: number;
  /** The second figure (pickFreshStat); null shows none. */
  fresh: FreshStat | null;
  latest: Job[];
  categories: CategoryWithCount[];
}) {
  const t = await getTranslations("home");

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
        <DiscoveryScene />
        <div
          aria-hidden
          className="from-background via-background/80 lg:via-background/70 absolute inset-0 -z-10 bg-gradient-to-t to-black/55 lg:bg-gradient-to-r lg:to-transparent"
        />
        <div
          aria-hidden
          className="from-background absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t to-transparent"
        />

        <div className="grid min-h-[min(46rem,calc(100svh-5rem))] grid-cols-1 gap-x-8 gap-y-6 p-6 pt-12 sm:p-10 sm:pt-20 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:p-14 lg:pt-14">
          {/* min-w-0: the swipeable chip row below is w-max — without it the
              column (and the page) grows to the row's width on phones. */}
          <div className="flex min-w-0 flex-col justify-end">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <LocalAreaPicker />
              <span className="text-foreground/80 hidden w-fit items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-sm font-medium backdrop-blur sm:inline-flex">
                <span className="relative flex size-2">
                  <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden" />
                  <span className="bg-primary relative inline-flex size-2 rounded-full" />
                </span>
                {t("heroEyebrow")}
              </span>
            </div>

            <h1 className="text-foreground mt-4 text-[clamp(2.75rem,6.6vw,6rem)] leading-[0.98] font-light tracking-[-0.05em] text-balance sm:mt-6">
              {t("heroTitle")}{" "}
              <span className="text-primary-ink">{t("heroTitleAccent")}</span>
            </h1>

            <p className="text-foreground/85 mt-4 max-w-xl text-base text-pretty sm:mt-6 sm:text-lg">
              {t("heroSubtitle")}
            </p>

            <HomeSearch
              categories={categories}
              titles={latest.map((job) => job.title)}
            />

            {/* One swipeable row on phones, wrapping from sm. */}
            <nav
              aria-label={t("quickLabel")}
              className="-mx-6 mt-4 [scrollbar-width:none] overflow-x-auto px-6 sm:mx-0 sm:overflow-visible sm:px-0"
            >
              <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
                <li>
                  <Link
                    href="/explore#near"
                    className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    <MapPin className="size-4" aria-hidden />
                    {t("quick.map")}
                  </Link>
                </li>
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
          </div>
          <HeroPicks />
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12 lg:col-start-1">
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
      </div>
    </section>
  );
}
