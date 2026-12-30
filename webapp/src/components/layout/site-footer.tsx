import { getLocale, getTranslations } from "next-intl/server";

import { CookieSettingsButton } from "@/components/consent/cookie-settings-button";
import { SoundToggle } from "@/components/ui/sound-toggle";
import { placeLabel } from "@/lib/place-label";
import { categoryLabel } from "@/lib/category-label";
import { getCategoriesWithCounts } from "@/lib/data/categories";
import { regionNames } from "@/lib/data/regions";
import { Link } from "@/i18n/navigation";
import { slugify } from "@/lib/slug";

import { ThemeToggle } from "./theme-toggle";
import { YollaLogo } from "./yolla-logo";

/** How many trades to link. Enough to cover the market, short of a link farm. */
const FOOTER_CATEGORIES = 12;

/**
 * The footer is the site's internal link graph.
 *
 * Every landing page we generate — fourteen regions, ~20 trades, and the
 * region × trade pages under them — used to be reachable only from the home
 * page's category grid or a search. Linking the regions and the busiest trades
 * from *every* page puts the whole long tail one hop from wherever a crawler
 * lands, which is the cheapest organic reach a job site can buy, and it is
 * exactly what the local competitors do.
 *
 * Categories come from the cached counts reader (5-minute window, shared with
 * the home grid), so this costs no extra database work per page.
 */
export async function SiteFooter() {
  const locale = await getLocale();
  const t = await getTranslations("footer");
  const tn = await getTranslations("nav");
  const plans = await getTranslations("tariffs");
  const year = new Date().getFullYear();
  const categories = (await getCategoriesWithCounts())
    .filter((c) => c.count > 0)
    .slice(0, FOOTER_CATEGORIES);
  const regions = regionNames();

  // py-2 below lg (phones and tablets): a 28px-tall link in a dense list is
  // easy to miss with a thumb; desktop keeps the compact rhythm.
  const linkClass =
    "hover:text-primary-ink block py-2 transition-colors lg:py-1";

  return (
    <footer className="text-muted-foreground mt-12 px-2 pb-3 text-sm sm:px-4">
      <div className="bg-card mx-auto w-full max-w-7xl overflow-hidden rounded-[2rem] px-5 pt-10 sm:px-10 sm:pt-14">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <nav aria-labelledby="footer-regions" className="col-span-2">
            <h2
              id="footer-regions"
              className="text-foreground mb-2 font-semibold"
            >
              {t("byRegion")}
            </h2>
            <ul className="grid grid-cols-2 gap-x-4">
              {regions.map((r) => (
                <li key={r}>
                  <Link href={`/hudud/${slugify(r)}`} className={linkClass}>
                    {placeLabel(locale, r).name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {categories.length > 0 ? (
            <nav aria-labelledby="footer-categories">
              <h2
                id="footer-categories"
                className="text-foreground mb-2 font-semibold"
              >
                {t("byCategory")}
              </h2>
              <ul>
                {categories.map((c) => (
                  <li key={c.id}>
                    <Link href={`/ish/${c.slug}`} className={linkClass}>
                      {categoryLabel(locale, c)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <nav aria-labelledby="footer-about">
            <h2
              id="footer-about"
              className="text-foreground mb-2 font-semibold"
            >
              {t("aboutHeading")}
            </h2>
            <ul>
              <li>
                <Link href="/jobs" className={linkClass}>
                  {tn("jobs")}
                </Link>
              </li>
              <li>
                <Link href="/companies" className={linkClass}>
                  {tn("companies")}
                </Link>
              </li>
              <li>
                <Link href="/explore" className={linkClass}>
                  {tn("map")}
                </Link>
              </li>
              <li>
                <Link href="/telegram" className={linkClass}>
                  {tn("telegram")}
                </Link>
              </li>
              <li>
                <Link href="/privacy" className={linkClass}>
                  {t("privacy")}
                </Link>
              </li>
              <li>
                <Link href="/terms" className={linkClass}>
                  {t("terms")}
                </Link>
              </li>
              <li>
                <CookieSettingsButton className="hover:text-primary-ink block cursor-pointer py-2 text-left transition-colors lg:py-1" />
              </li>
            </ul>
          </nav>
        </div>

        {/* The employer's door, on every page and out of the seeker's way. */}
        <nav
          aria-labelledby="footer-business"
          className="border-border mt-10 flex flex-col gap-x-6 border-t pt-6 sm:flex-row sm:items-center"
        >
          <h2
            id="footer-business"
            className="text-foreground font-semibold sm:mr-auto"
          >
            {tn("business")}
          </h2>
          <Link href="/employer" className={linkClass}>
            {tn("forEmployers")}
          </Link>
          <Link href="/employer/jobs/new" className={linkClass}>
            {tn("postVacancy")}
          </Link>
          <Link href="/tariflar" className={linkClass}>
            {plans("title")}
          </Link>
        </nav>

        <div className="border-border mt-6 flex flex-col items-center justify-between gap-3 border-t pt-6 sm:flex-row">
          <div className="flex items-center gap-2">
            <YollaLogo withWordmark={false} />
            <span>{t("tagline")}</span>
          </div>
          {/* Theme and sound: set once and forgotten, so they live here and
              in the phone drawer rather than in the header. */}
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <SoundToggle />
          </div>
          <p>
            © {year} Yolla. {t("rights")}
          </p>
        </div>

        {/* The wordmark as the page's closing image — decorative, the logo
            above already names the site for assistive tech. */}
        <p
          aria-hidden
          className="font-logo text-foreground -mb-[0.2em] pt-6 text-center text-[clamp(5rem,22vw,20rem)] leading-[0.9] font-black tracking-[-0.06em] select-none"
        >
          yolla
        </p>
      </div>
    </footer>
  );
}
