import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { categoryLabel } from "@/lib/category-label";
import { categoryEmoji, categoryImage } from "@/lib/categories-meta";
import type { CategoryWithCount } from "@/lib/data/categories";
import { groupNumber } from "@/lib/format";

import { Panel, SectionHeading } from "./section-heading";

/** How many trades get a photo card; the rest are listed as links below. */
const FEATURED = 8;

/**
 * Trades with open vacancies right now, busiest first: the top ones as photo
 * cards, every other active trade as a compact link underneath — so "all
 * trades" is on the page itself rather than a promise of a page. Empty trades
 * are hidden (a grid of "0 vacancies" reads as a dead site), and no total is
 * ever hardcoded: the list is exactly what the database has.
 */
export async function CategoryCards({
  index,
  categories,
}: {
  index: string;
  categories: CategoryWithCount[];
}) {
  const locale = await getLocale();
  const t = await getTranslations("home");
  const active = categories.filter((c) => c.count > 0);
  if (active.length === 0) return null;
  const featured = active.slice(0, FEATURED);
  const rest = active.slice(FEATURED);

  return (
    <Panel id="categories">
      <SectionHeading
        index={index}
        eyebrow={t("categoriesTitle")}
        title={t("categoriesLead")}
      />

      <ul className="mt-10 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
        {featured.map((c) => {
          const photo = categoryImage(c);
          return (
            <li key={c.id}>
              <Link
                href={`/ish/${c.slug}`}
                // min-h-min: with overflow-hidden an aspect-ratio box stops
                // growing for its content, so on a 320px phone a three-line
                // trade name ran into the arrow and out of the card.
                className="group bg-muted relative isolate flex aspect-[4/5] min-h-min flex-col justify-between gap-3 overflow-hidden rounded-3xl p-3 min-[400px]:p-4 sm:aspect-[4/4.6] sm:p-5"
              >
                {photo ? (
                  <>
                    {photo.startsWith("/") ? (
                      // Our own photos: resized to the card (a phone gets
                      // a ~200px-wide file, not the 1200px original).
                      <Image
                        src={photo}
                        alt=""
                        fill
                        sizes="(min-width: 768px) 25vw, 50vw"
                        className="-z-20 object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <>
                        {/* A CMS banner can live on any https host, so a
                            plain lazy <img> rather than next/image's
                            allowlist. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 -z-20 size-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      </>
                    )}
                    <span
                      aria-hidden
                      className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/10 to-black/0"
                    />
                  </>
                ) : null}
                <span className="flex items-start justify-between">
                  <span aria-hidden className="text-4xl leading-none">
                    {photo ? null : categoryEmoji(c)}
                  </span>
                  <span className="bg-card/90 text-foreground flex size-9 items-center justify-center rounded-full backdrop-blur transition-transform group-hover:rotate-45">
                    <ArrowUpRight className="size-4" />
                  </span>
                </span>
                <span className="mt-auto">
                  <span
                    className={`block text-[15px] leading-tight font-semibold [overflow-wrap:break-word] min-[400px]:text-lg sm:text-xl ${photo ? "text-white" : "text-foreground"}`}
                  >
                    {categoryLabel(locale, c)}
                  </span>
                  <span
                    className={`mt-1 block text-sm ${photo ? "text-white/80" : "text-muted-foreground"}`}
                  >
                    {t("vacancyCount", {
                      count: groupNumber(c.count),
                      num: c.count,
                    })}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {rest.length > 0 ? (
        <div className="mt-8">
          <h3 className="text-muted-foreground text-sm font-medium">
            {t("allCategories")}
          </h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {rest.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/ish/${c.slug}`}
                  className="border-border text-foreground hover:bg-muted inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors"
                >
                  {categoryLabel(locale, c)}
                  <span className="text-muted-foreground">
                    {groupNumber(c.count)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
