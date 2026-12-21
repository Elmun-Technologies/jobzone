import { useLocale } from "next-intl";
import { useMemo, useState } from "react";
import { categoryLabel } from "@/lib/category-label";
import { kmTo } from "@/lib/commute";
import type { Job } from "@/lib/data/types";
import { haversineMeters, type LatLng } from "@/lib/geo";
import { foldJobSearch, jobSearchWords } from "@/lib/search-term";
import { jobLatLng } from "@/lib/uz-geo";

import { LIST_PAGE, mapHeading, visibleCards } from "./map-heading";

/** Average rating + review count per company id (map "by rating" facet). */
export type MapRatings = Record<string, { avg: number; count: number }>;

const NEAR_RADIUS_M = 10_000;
const SALARY_FROM = 4_000_000; // "4 mln dan" chip
const TOP_RATED_MIN = 4; // avg rating for the top-rated facet

type Located = Job & {
  lat: number;
  lng: number;
  /** The posting's own coordinates (null when it has no exact address). */
  exactLat: number | null;
  exactLng: number | null;
  distance: number | null;
  /** Km from home — exact addresses only, never a city-centre stand-in. */
  homeKm: number | null;
};

/** Both map engines and the list share the same filtered jobs and page limit. */
export function useMapResults({
  jobs,
  total,
  ratings,
  loc,
  home,
  activeId,
  query,
  jobType,
  radiusKm,
  nearMe,
  category,
  company,
  topRated,
  salaryOn,
  schedule22,
  sortNearest,
}: {
  jobs: Job[];
  total: number;
  ratings?: MapRatings;
  loc: LatLng | null;
  home: LatLng | null;
  activeId: string | null;
  query: string;
  jobType: string;
  radiusKm: number | null;
  nearMe: boolean;
  category: string;
  company: string;
  topRated: boolean;
  salaryOn: boolean;
  schedule22: boolean;
  sortNearest: boolean;
}) {
  const locale = useLocale();
  const located = useMemo<Located[]>(
    () =>
      jobs.flatMap((j) => {
        const pos = jobLatLng(j);
        if (!pos) return [];
        const exact =
          !j.sourceUrl &&
          !j.sourceName &&
          j.lat === pos.lat &&
          j.lng === pos.lng;
        return {
          ...j,
          lat: pos.lat,
          lng: pos.lng,
          exactLat: exact ? j.lat : null,
          exactLng: exact ? j.lng : null,
          // A district/city stand-in cannot establish an exact distance.
          distance: loc && exact ? haversineMeters(loc, pos) : null,
          homeKm: exact ? kmTo(home, j.lat, j.lng) : null,
        };
      }),
    [jobs, loc, home],
  );

  // Stored names (what the filter compares), in the order of their labels.
  const categories = useMemo(
    () =>
      (
        [
          ...new Set(located.map((j) => j.categoryName).filter(Boolean)),
        ] as string[]
      ).sort((a, b) =>
        categoryLabel(locale, { name: a }).localeCompare(
          categoryLabel(locale, { name: b }),
          locale,
        ),
      ),
    [located, locale],
  );
  const companies = useMemo(() => {
    const seen = new Map<string, string>();
    for (const j of located)
      if (!seen.has(j.companyId)) seen.set(j.companyId, j.companyName);
    return [...seen.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [located]);

  const q = useMemo(() => jobSearchWords(query), [query]);
  const shown = useMemo(
    () =>
      located.filter((j) => {
        if (q.length) {
          const text = foldJobSearch(
            [j.title, j.companyName, j.categoryName].join(" "),
          );
          if (!q.every((word) => text.includes(word))) return false;
        }
        if (jobType && j.jobType !== jobType) return false;
        if (
          radiusKm != null &&
          home &&
          (j.homeKm == null || j.homeKm > radiusKm)
        ) {
          return false;
        }
        if (nearMe && (j.distance == null || j.distance > NEAR_RADIUS_M)) {
          return false;
        }
        if (category && j.categoryName !== category) return false;
        if (company && j.companyId !== company) return false;
        if (topRated && (ratings?.[j.companyId]?.avg ?? 0) < TOP_RATED_MIN) {
          return false;
        }
        // Never compare a shift, a year or a different currency with
        // the monthly 4M UZS shortcut.
        if (
          salaryOn &&
          (j.salaryPeriod !== "month" ||
            j.currency.toUpperCase() !== "UZS" ||
            (j.salaryMax ?? j.salaryMin ?? 0) < SALARY_FROM)
        ) {
          return false;
        }
        if (schedule22 && j.schedulePattern !== "2_2") return false;
        return true;
      }),
    [
      located,
      q,
      jobType,
      radiusKm,
      home,
      nearMe,
      category,
      company,
      topRated,
      salaryOn,
      schedule22,
      ratings,
    ],
  );

  // The list order: nearest to home first when there is a home (pinless
  // jobs last, in incoming order), else the feed's own order.
  const listed = useMemo(() => {
    if (!home || !sortNearest) return shown;
    return shown
      .map((j, i) => ({ j, i }))
      .sort((a, b) => {
        const da = a.j.homeKm;
        const db = b.j.homeKm;
        if (da == null && db == null) return a.i - b.i;
        if (da == null) return 1;
        if (db == null) return -1;
        return da - db || a.i - b.i;
      })
      .map((e) => e.j);
  }, [shown, home, sortNearest]);

  // Extra facets behind "Filtrlar" — the badge counts them.
  const extraCount = [
    nearMe,
    !!category,
    !!company,
    topRated,
    salaryOn,
    schedule22,
  ].filter(Boolean).length;
  const sheetCount = extraCount + (radiusKm != null && home ? 1 : 0);

  // Cards render a page at a time; a new filter starts from the first page.
  const filterSig = [
    q,
    jobType,
    radiusKm,
    nearMe,
    category,
    company,
    topRated,
    salaryOn,
    schedule22,
    sortNearest,
  ].join("|");
  const [page, setPage] = useState({ sig: filterSig, limit: LIST_PAGE });
  const limit = page.sig === filterSig ? page.limit : LIST_PAGE;
  const showMore = () => setPage({ sig: filterSig, limit: limit + LIST_PAGE });
  const cards = useMemo(
    () => visibleCards(listed, limit, activeId),
    [listed, limit, activeId],
  );

  const heading = mapHeading({
    total,
    onMap: located.length,
    shown: listed.length,
    filtered: q.length > 0 || !!jobType || sheetCount > 0,
  });

  return {
    categories,
    companies,
    shown,
    listed,
    cards,
    heading,
    sheetCount,
    limit,
    showMore,
  };
}
