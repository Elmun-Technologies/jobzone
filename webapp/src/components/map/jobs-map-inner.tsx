"use client";

import {
  List,
  ScanSearch,
  Globe,
  Minus,
  Moon,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSiteConfig } from "@/components/site-config/site-config-provider";

import { categoryLabel } from "@/lib/category-label";
import { useDocumentDark } from "@/lib/use-document-dark";

import { HomePointButton } from "@/components/commute/home-point-button";
import { Link } from "@/i18n/navigation";
import { COMMUTE_RADII_KM } from "@/lib/commute";
import type { Job } from "@/lib/data/types";
import { groupNumber } from "@/lib/format";
import { useUserLocation } from "@/lib/geo";
import { useHomePoint } from "@/lib/home-point";
import { useLocalArea } from "@/lib/use-local-area";
import { cn } from "@/lib/utils";

import { areaCamera, exploreEntry } from "./explore-camera";
import { PinCardOverlay, usePinHover } from "./job-pin-card";
import { LeafletMap } from "./leaflet-map";
import type { MapBox, MapQuery } from "@/lib/map-query";
import type { MapApi } from "./map-api";
import { MapListRow } from "./map-list-row";
import { MapPaySwitch } from "./map-pay-switch";
import { setActivePin } from "./pin-markup";
import { useMapPages } from "./use-map-pages";
import { useMapResults, type MapRatings } from "./use-map-results";
import { YandexMap } from "./yandex-map";

export type { MapRatings } from "./use-map-results";

/** From this width the list panel starts open. */
const LIST_OPEN_QUERY = "(min-width: 1280px)";
/** From this width the desktop layout (floating panels) applies. */
const DESKTOP_QUERY = "(min-width: 1024px)";
// Work-type tabs. "" = all; blue-collar types first, the row scrolls for the
// rest. Labels come from the shared `jobs.type.*` catalogue.
const JOB_TYPES = [
  "",
  "full_time",
  "part_time",
  "rotational",
  "temporary",
  "contract",
  "internship",
] as const;

/** Zoom that frames a radius around home. */
function zoomForRadius(km: number | null): number {
  if (km == null) return 13;
  if (km <= 2) return 14;
  if (km <= 5) return 13;
  if (km <= 10) return 12;
  return 11;
}

export default function JobsMapInner({
  jobs: firstJobs,
  total: initialTotal,
  ratings,
  fullBleed = false,
  daily = false,
  nextOffset,
}: {
  jobs: Job[];
  /** Open vacancies in all; the map may hold fewer (MAP_JOB_CAP). */
  total: number;
  ratings?: MapRatings;
  /** Immersive mode (the /explore "map search"): wheel-zoom stays enabled. */
  fullBleed?: boolean;
  daily?: boolean;
  nextOffset?: number | null;
}) {
  const locale = useLocale();
  const t = useTranslations("explore");
  const tj = useTranslations("jobs");
  const tc = useTranslations("commute");
  const { point: home } = useHomePoint();
  const { loc, status, request } = useUserLocation();

  const { area } = useLocalArea();
  const [entry] = useState(() =>
    fullBleed ? exploreEntry(window.location) : null,
  );
  const opening = useMemo(
    () =>
      entry?.target ??
      (entry && !entry.explicit ? areaCamera(area) : null) ??
      (home ? { to: home, zoom: 13 } : null),
    [entry, area, home],
  );
  // Both engines use their initial camera only at mount. A profile or
  // already-permitted device fix may arrive later, including after onApi.
  const [initial] = useState(opening);
  const lastOpening = useRef(initial);
  const browsing = useRef(false);
  function keepView() {
    browsing.current = true;
  }

  const [api, setApi] = useState<MapApi | null>(null);
  // The vacancy picked on the map or in the phone strip, and the list row
  // under the pointer (kept apart, so leaving a row never drops a pick).
  const [activeId, setActiveId] = useState<string | null>(null);
  const [rowHoverId, setRowHoverId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // The map is client-only (no SSR), so the width is known at first render.
  const [listOpen, setListOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia(LIST_OPEN_QUERY).matches,
  );
  const [sortNearest, setSortNearest] = useState(true);

  // The homepage links into the map with these search shortcuts.
  const [filters] = useState(
    () => new URLSearchParams(fullBleed ? window.location.search : ""),
  );
  const [query, setQuery] = useState(filters.get("q") ?? "");
  const [jobType, setJobType] = useState("");
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [nearMe, setNearMe] = useState(false);
  const [category, setCategory] = useState("");
  const [company, setCompany] = useState("");
  const [topRated, setTopRated] = useState(false);
  const [salaryOn, setSalaryOn] = useState(
    !daily && filters.get("minSalary") === "4000000",
  );
  const [schedule22, setSchedule22] = useState(
    filters.get("schedule") === "2_2",
  );
  const [bounds, setBounds] = useState<MapBox>();
  const text = query.trim().slice(0, 120);
  const scope: MapQuery | null =
    fullBleed &&
    (text || bounds || jobType || salaryOn || schedule22 || category || company)
      ? {
          ...(text ? { q: text } : {}),
          ...(bounds ? { bounds } : {}),
          ...(jobType ? { jobType } : {}),
          ...(salaryOn ? { salary: true } : {}),
          ...(schedule22 ? { schedule: true } : {}),
          ...(category ? { category } : {}),
          ...(company ? { company } : {}),
        }
      : null;
  const {
    jobs,
    total,
    load,
    status: pageStatus,
    hasMore,
  } = useMapPages(firstJobs, initialTotal, nextOffset, daily, scope);
  const [yandexFailed, setYandexFailed] = useState(false);
  // Night tiles by default in the dark theme; the map's own sun/moon
  // button still flips them either way.
  const docDark = useDocumentDark();
  const [mapDarkOverride, setMapDark] = useState<boolean | null>(null);
  const mapDark = mapDarkOverride ?? docDark;
  const { yandexMapsKey } = useSiteConfig();
  const useYandex = !!yandexMapsKey && !yandexFailed;
  const hasRatings = ratings != null && Object.keys(ratings).length > 0;

  const carouselRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // A pin selects its card: on a phone in the strip under the map, on a
  // desktop in the list panel (opened if it was closed). The card links on.
  const onPinClick = useCallback((id: string) => {
    setActiveId(id);
    if (window.matchMedia(DESKTOP_QUERY).matches) {
      setListOpen(true);
      return;
    }
    // The strip renders the picked card even past its first page; scroll
    // once it is in the DOM.
    requestAnimationFrame(() => {
      const strip = carouselRef.current;
      const card = strip?.querySelector<HTMLElement>(
        `[data-card-id="${CSS.escape(id)}"]`,
      );
      if (strip && card) {
        strip.scrollTo({ left: card.offsetLeft - 12, behavior: "smooth" });
      }
    });
  }, []);
  // The desktop top panel covers the map's first ~88px.
  const {
    wrapRef,
    hover,
    api: hoverApi,
    handlers,
  } = usePinHover(onPinClick, daily ? 138 : 88);

  const {
    categories,
    companies,
    shown,
    listed,
    cards,
    heading,
    sheetCount,
    limit,
    showMore,
  } = useMapResults({
    jobs,
    total,
    ratings,
    loc,
    home,
    activeId,
    query: fullBleed ? "" : query,
    jobType,
    radiusKm,
    nearMe,
    category,
    company,
    topRated,
    salaryOn,
    schedule22,
    sortNearest,
  });

  function resetFilters() {
    setBounds(undefined);
    setRadiusKm(null);
    setNearMe(false);
    setCategory("");
    setCompany("");
    setTopRated(false);
    setSalaryOn(false);
    setSchedule22(false);
  }

  function toggleNearMe() {
    if (!nearMe && !loc) request();
    setNearMe((v) => !v);
  }

  // Never chase area changes while someone is moving the map, inspecting a
  // vacancy or filtering. Only explicit camera controls can move it then.
  useEffect(() => {
    if (
      !api ||
      !opening ||
      browsing.current ||
      query ||
      jobType ||
      sheetCount ||
      activeId
    )
      return;
    const last = lastOpening.current;
    if (
      last &&
      last.to.lat === opening.to.lat &&
      last.to.lng === opening.to.lng &&
      last.zoom === opening.zoom
    )
      return;
    lastOpening.current = opening;
    api.panTo(opening.to, opening.zoom);
  }, [api, opening, query, jobType, sheetCount, activeId]);

  useEffect(() => {
    if (api && home && !nearMe && radiusKm != null)
      api.panTo(home, zoomForRadius(radiusKm));
  }, [api, home, radiusKm, nearMe]);
  useEffect(() => {
    if (api && loc && nearMe) api.panTo(loc, 13);
  }, [api, loc, nearMe]);

  // The ink pin follows the hovered row / selected card / hovered pin.
  const lit = rowHoverId ?? activeId ?? hover?.jobId ?? null;
  useEffect(() => {
    if (useYandex) setActivePin(wrapRef.current, lit);
  }, [useYandex, lit, shown, wrapRef]);

  // Desktop: a pin's card scrolls into view in the list panel.
  useEffect(() => {
    if (!activeId || !listOpen) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-row-id="${CSS.escape(activeId)}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeId, listOpen, cards]);

  // Phone strip: the card that settles in view selects its pin; nearing
  // the end of the strip brings the next page.
  const scrollTick = useRef<number | null>(null);
  function onStripScroll() {
    if (scrollTick.current != null) return;
    scrollTick.current = requestAnimationFrame(() => {
      scrollTick.current = null;
      const strip = carouselRef.current;
      const first = strip?.firstElementChild as HTMLElement | null;
      if (!strip || !first) return;
      const step = first.offsetWidth + 8;
      const i = Math.round(strip.scrollLeft / step);
      const job = cards[i];
      if (job && job.id !== activeId) {
        setActiveId(job.id);
        api?.panTo({ lat: job.lat, lng: job.lng });
      }
      if (i >= cards.length - 3 && limit < listed.length) showMore();
    });
  }

  // --- pieces shared by the desktop panels and the phone overlay ---------

  const floatShadow = "shadow-[0_6px_20px_-6px_rgb(10_10_10/0.3)]";

  const paySwitch = <MapPaySwitch daily={daily} />;
  const dailyNote = daily ? (
    <p className="bg-card/95 text-foreground border-border rounded-xl border px-3 py-2 text-center text-xs font-medium shadow-sm backdrop-blur">
      {t("map.dailyNote")}
    </p>
  ) : null;
  const searchField = (
    <div className="relative min-w-0 flex-1">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("map.searchPlaceholder")}
        aria-label={t("map.searchPlaceholder")}
        className="border-border bg-card text-foreground placeholder:text-muted-foreground focus-visible:ring-ring h-11 w-full rounded-xl border pr-10 pl-10 text-sm outline-none focus-visible:ring-2 [&::-webkit-search-cancel-button]:hidden"
      />
      {query ? (
        <button
          type="button"
          onClick={() => setQuery("")}
          aria-label={t("map.clearSearch")}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg outline-none focus-visible:ring-2"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );

  const typeTabs = (
    <div
      role="tablist"
      aria-label={tj("jobType")}
      className="bg-card flex [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-full p-1 [&::-webkit-scrollbar]:hidden"
    >
      {JOB_TYPES.map((jt) => (
        <button
          key={jt || "all"}
          type="button"
          role="tab"
          aria-selected={jobType === jt}
          onClick={() => setJobType(jt)}
          className={cn(
            "focus-visible:ring-ring h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2",
            jobType === jt
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {jt === "" ? t("map.allTypes") : tj(`type.${jt}`)}
        </button>
      ))}
    </div>
  );

  const selectCls =
    "border-border bg-background text-foreground focus-visible:ring-ring h-10 w-full rounded-xl border px-3 text-sm outline-none focus-visible:ring-2";

  const facets = (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {categories.length > 0 ? (
          <select
            aria-label={t("map.byCategory")}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={selectCls}
          >
            <option value="">{t("map.allCategories")}</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(locale, { name: c })}
              </option>
            ))}
          </select>
        ) : null}
        {companies.length > 1 ? (
          <select
            aria-label={t("map.byCompany")}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className={selectCls}
          >
            <option value="">{t("map.allCompanies")}</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip
          active={nearMe}
          onClick={toggleNearMe}
          label={status === "locating" ? t("map.locating") : t("map.nearMe")}
        />
        {!daily && (
          <Chip
            active={salaryOn}
            onClick={() => setSalaryOn((v) => !v)}
            label={t("map.salaryFrom")}
          />
        )}
        <Chip
          active={schedule22}
          onClick={() => setSchedule22((v) => !v)}
          label={t("map.schedule22")}
        />
        {hasRatings ? (
          <Chip
            active={topRated}
            onClick={() => setTopRated((v) => !v)}
            label={t("map.topRated")}
          />
        ) : null}
      </div>
    </div>
  );

  // Home point + commute radius, then the facets: the phone sheet and the
  // desktop filter popover show the same thing.
  const filterBody = (
    <div className="space-y-4">
      <div>
        <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
          {tc("radiusTitle")}
        </p>
        <div className="flex flex-wrap gap-2">
          <HomePointButton className="min-h-9" />
          {home
            ? [null, ...COMMUTE_RADII_KM].map((km) => (
                <Chip
                  key={km ?? "any"}
                  active={radiusKm === km}
                  onClick={() => setRadiusKm(km)}
                  label={
                    km == null ? tc("radiusAny") : tc("radiusWithin", { km })
                  }
                />
              ))
            : null}
        </div>
      </div>
      {facets}
    </div>
  );

  const filterActions = (tall: boolean) => (
    <div className={cn("flex gap-2", tall ? "mt-6" : "mt-4")}>
      <button
        type="button"
        onClick={resetFilters}
        className={cn(
          "border-border focus-visible:ring-ring flex-1 rounded-xl border text-sm font-semibold outline-none focus-visible:ring-2",
          tall ? "h-12" : "h-10",
        )}
      >
        {t("map.reset")}
      </button>
      <button
        type="button"
        onClick={() => {
          setSheetOpen(false);
          setMoreOpen(false);
        }}
        className={cn(
          "bg-foreground text-background focus-visible:ring-ring flex-[2] rounded-xl text-sm font-semibold outline-none focus-visible:ring-2",
          tall ? "h-12" : "h-10",
        )}
      >
        {t("map.showResults", { count: listed.length })}
      </button>
    </div>
  );

  const emptyMessage =
    pageStatus === "loading"
      ? t("map.loadingPins")
      : pageStatus === "error"
        ? t("map.retryPins")
        : scope
          ? t("map.emptyFiltered")
          : jobs.length === 0
            ? daily
              ? t("map.dailyEmpty")
              : t("map.emptyNoJobs")
            : fullBleed && hasMore
              ? t("map.emptyPartial")
              : t("map.emptyFiltered");
  const pinProgress = t("map.pinProgress", {
    count: groupNumber(jobs.length),
    total: groupNumber(total),
  });
  const pageMessage =
    pageStatus === "error"
      ? t("map.retryPins")
      : pageStatus === "loading"
        ? t("map.loadingPins")
        : null;

  const headingBlock = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0" aria-live="polite">
        {bounds && (
          <button
            type="button"
            className="mb-1 text-xs underline"
            onClick={() => setBounds(undefined)}
          >
            {t("map.country")} ×
          </button>
        )}
        <p className="text-foreground text-[15px] font-bold">
          {t("map.total", {
            count: groupNumber(heading.count),
            num: heading.count,
          })}
        </p>
        {heading.onMap != null ? (
          <p className="text-muted-foreground text-xs">
            {t("map.onMap", { count: groupNumber(heading.onMap) })}
          </p>
        ) : heading.among != null ? (
          <p className="text-muted-foreground text-xs">
            {t("map.amongOnMap", { count: groupNumber(heading.among) })}
          </p>
        ) : null}
      </div>
      {home ? (
        <div className="bg-muted flex shrink-0 rounded-full p-0.5 text-xs font-semibold">
          {[true, false].map((near) => (
            <button
              key={String(near)}
              type="button"
              aria-pressed={sortNearest === near}
              onClick={() => setSortNearest(near)}
              className={cn(
                "focus-visible:ring-ring h-7 rounded-full px-3 transition-colors outline-none focus-visible:ring-2",
                sortNearest === near
                  ? "bg-background text-foreground shadow-[0_1px_3px_rgb(10_10_10/0.12)]"
                  : "text-muted-foreground",
              )}
            >
              {near ? tc("sortNearest") : t("map.sortNewest")}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  const ctrlBtn =
    "border-border bg-card text-foreground hover:bg-muted focus-visible:ring-ring flex size-10 items-center justify-center border shadow-[0_2px_8px_rgb(10_10_10/0.12)] transition-colors outline-none focus-visible:ring-2";

  const pillBtn = (active: boolean) =>
    cn(
      "focus-visible:ring-ring inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-2",
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-card text-foreground hover:border-foreground/40",
    );

  return (
    <div
      className="relative isolate h-full w-full"
      onPointerDownCapture={keepView}
      onWheelCapture={keepView}
      onKeyDownCapture={keepView}
    >
      {/* Keep the map engine below its controls. The outer stacking context
          also keeps the carousel and controls below the consent banner. */}
      <div ref={wrapRef} {...handlers} className="absolute inset-0 isolate">
        {useYandex ? (
          <YandexMap
            jobs={shown}
            loc={loc}
            home={home}
            homeLabel={tc("chipSet")}
            initial={initial}
            locale={locale}
            youAreHere={t("map.youAreHere")}
            activeId={lit}
            onPinClick={onPinClick}
            hoverApi={hoverApi}
            onApi={setApi}
            wheelZoom={fullBleed}
            onError={() => setYandexFailed(true)}
          />
        ) : (
          <LeafletMap
            jobs={shown}
            loc={loc}
            home={home}
            initial={initial}
            activeId={lit}
            mapDark={mapDark}
            wheelZoom={fullBleed}
            onApi={setApi}
          />
        )}

        {/* Hover preview at the hovered pin (desktop). */}
        {hover
          ? (() => {
              const j = shown.find((x) => x.id === hover.jobId);
              return j ? (
                <PinCardOverlay
                  hover={hover}
                  job={j}
                  rating={ratings?.[j.companyId]}
                  distance={j.distance}
                />
              ) : null;
            })()
          : null}
      </div>

      {/* Desktop: search, work types and filters float over the map. */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-[1000] hidden lg:block">
        <div
          className={cn(
            "border-border bg-card/95 pointer-events-auto flex items-center gap-2 rounded-2xl border p-2 backdrop-blur",
            floatShadow,
          )}
        >
          {paySwitch}
          <button
            type="button"
            onClick={() => setListOpen((v) => !v)}
            aria-expanded={listOpen}
            aria-controls="explore-list"
            aria-label={listOpen ? t("map.closeList") : t("map.openList")}
            title={listOpen ? t("map.closeList") : t("map.openList")}
            className={pillBtn(listOpen)}
          >
            {listOpen ? (
              <PanelLeftClose className="size-[18px]" aria-hidden />
            ) : (
              <PanelLeftOpen className="size-[18px]" aria-hidden />
            )}
            <span className="hidden xl:inline">{t("listView")}</span>
          </button>
          <div className="w-48 shrink-0 xl:w-60 2xl:w-80">{searchField}</div>
          <div className="min-w-0 flex-1">{typeTabs}</div>
          <button
            type="button"
            onClick={toggleNearMe}
            aria-pressed={nearMe}
            className={pillBtn(nearMe)}
          >
            <Navigation className="size-4" aria-hidden />
            {status === "locating" && nearMe
              ? t("map.locating")
              : t("map.nearMe")}
          </button>
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="explore-filters"
            onClick={() => setMoreOpen((v) => !v)}
            className={pillBtn(sheetCount > 0)}
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            {t("map.filters")}
            {sheetCount > 0 ? ` · ${sheetCount}` : ""}
          </button>
        </div>
        {daily && !moreOpen ? (
          <div
            className={cn(
              "mt-2 flex justify-center",
              listOpen && "pl-[396px] xl:pl-[436px]",
            )}
          >
            {dailyNote}
          </div>
        ) : null}
        {moreOpen ? (
          <div
            id="explore-filters"
            role="region"
            aria-label={t("map.filters")}
            className={cn(
              "wizfade border-border bg-background pointer-events-auto mt-2 ml-auto w-[440px] max-w-full rounded-2xl border p-4",
              floatShadow,
            )}
          >
            {filterBody}
            {filterActions(false)}
          </div>
        ) : null}
      </div>

      {/* Desktop: the results as a floating panel over the map. */}
      {listOpen ? (
        <aside
          id="explore-list"
          aria-label={t("listView")}
          className={cn(
            "border-border bg-background absolute top-[5.5rem] bottom-4 left-4 z-[999] hidden w-[380px] flex-col overflow-hidden rounded-2xl border lg:flex xl:w-[420px]",
            floatShadow,
          )}
        >
          <div className="border-border border-b px-4 pt-3 pb-2.5">
            {headingBlock}
          </div>
          <ul
            ref={listRef}
            className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-3"
          >
            {cards.map((j) => (
              <li key={j.id}>
                <MapListRow
                  job={j}
                  exactLat={j.exactLat}
                  exactLng={j.exactLng}
                  active={lit === j.id}
                  onHover={setRowHoverId}
                />
              </li>
            ))}
            {limit < listed.length ? (
              <li className="pt-1 pb-2">
                <button
                  type="button"
                  onClick={showMore}
                  className="border-border text-foreground hover:border-foreground/40 focus-visible:ring-ring h-10 w-full rounded-xl border text-sm font-semibold transition-colors outline-none focus-visible:ring-2"
                >
                  {t("map.showMore")}
                </button>
              </li>
            ) : null}
            {listed.length === 0 ? (
              <li className="text-muted-foreground py-10 text-center text-sm">
                <span className="text-foreground block font-semibold">
                  {emptyMessage}
                </span>
                {daily && !scope && !jobs.length && (
                  <p className="mt-2 px-3 text-pretty">
                    {t("map.dailyEmptyBody")}
                  </p>
                )}
              </li>
            ) : null}
          </ul>
        </aside>
      ) : null}

      {/* Phone: search, filters and type tabs float over the map. */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[1000] space-y-2 px-3 lg:hidden">
        <div className="pointer-events-auto rounded-full shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]">
          {paySwitch}
        </div>
        <div className="pointer-events-auto flex gap-2 rounded-2xl">
          <div className="min-w-0 flex-1 rounded-xl shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]">
            {searchField}
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            aria-label={t("map.filters")}
            className={cn(
              "focus-visible:ring-ring relative flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)] outline-none focus-visible:ring-2",
              sheetCount > 0
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground",
            )}
          >
            <SlidersHorizontal className="size-[18px]" aria-hidden />
            {sheetCount > 0 ? (
              <span className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full text-[11px] font-bold">
                {sheetCount}
              </span>
            ) : null}
          </button>
          <Link
            href={daily ? "/jobs?pay=daily" : "/jobs"}
            prefetch={false}
            aria-label={t("listView")}
            className="border-border bg-card text-foreground focus-visible:ring-ring flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)] outline-none focus-visible:ring-2"
          >
            <List className="size-[18px]" aria-hidden />
          </Link>
        </div>
        <div className="pointer-events-auto rounded-full shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)] [@media(max-height:740px)]:hidden">
          {typeTabs}
        </div>
        {dailyNote}
      </div>

      {/* Loading is independent of the list panel and local filters. A match
          may exist only in a later batch, even when there are no cards. */}
      {fullBleed && hasMore ? (
        <div
          className={cn(
            "pointer-events-none absolute left-3 z-[1000] flex justify-center lg:right-20 lg:bottom-7 lg:left-auto",
            cards.length
              ? "right-16 bottom-[10.5rem] max-lg:[@media(max-height:665px)]:bottom-[12.5rem]"
              : "right-3 bottom-7",
          )}
        >
          <button
            type="button"
            disabled={pageStatus === "loading"}
            aria-busy={pageStatus === "loading"}
            onClick={load}
            className={cn(
              "border-border bg-card text-foreground focus-visible:ring-ring pointer-events-auto min-h-11 rounded-2xl border px-4 py-2 text-center text-sm font-semibold outline-none focus-visible:ring-2 disabled:cursor-wait",
              floatShadow,
            )}
          >
            {pageMessage ?? t("map.loadPins")}
            <span className="text-muted-foreground block text-xs font-medium tabular-nums">
              {pinProgress}
            </span>
          </button>
        </div>
      ) : null}
      {fullBleed ? (
        <span role="status" className="sr-only">
          {pageMessage ?? pinProgress}
        </span>
      ) : null}

      {/* Map controls: zoom, base map, near me. Above the phone strip. */}
      <div
        className={cn(
          "absolute right-3 z-[1000] flex flex-col items-end gap-2 lg:right-4 lg:bottom-6",
          cards.length ? "bottom-[9.5rem]" : "bottom-28",
          "max-lg:[@media(max-height:665px)]:flex-row",
        )}
      >
        {fullBleed && api?.bounds && (
          <>
            <button
              type="button"
              className={cn(
                ctrlBtn,
                "rounded-xl",
                bounds && "bg-primary text-primary-foreground",
              )}
              title={t("map.here")}
              aria-label={t("map.here")}
              onClick={() => {
                setActiveId(null);
                setBounds(api.bounds?.());
              }}
            >
              <ScanSearch className="size-5" />
            </button>
            {bounds && (
              <button
                type="button"
                className={cn(ctrlBtn, "rounded-xl")}
                title={t("map.country")}
                aria-label={t("map.country")}
                onClick={() => {
                  setActiveId(null);
                  setBounds(undefined);
                }}
              >
                <Globe className="size-5" />
              </button>
            )}
          </>
        )}
        <div className="flex flex-col overflow-hidden rounded-xl max-lg:[@media(max-height:665px)]:flex-row">
          <button
            type="button"
            aria-label={t("map.zoomIn")}
            onClick={() => api?.zoomBy(1)}
            className={cn(ctrlBtn, "rounded-t-xl border-b-0")}
          >
            <Plus className="size-4" />
          </button>
          <button
            type="button"
            aria-label={t("map.zoomOut")}
            onClick={() => api?.zoomBy(-1)}
            className={cn(ctrlBtn, "rounded-b-xl")}
          >
            <Minus className="size-4" />
          </button>
        </div>
        {!useYandex ? (
          <button
            type="button"
            onClick={() => setMapDark(!mapDark)}
            aria-label={t("map.mapTheme")}
            className={cn(ctrlBtn, "rounded-xl")}
          >
            {mapDark ? (
              <Sun className="size-4" aria-hidden />
            ) : (
              <Moon className="size-4" aria-hidden />
            )}
          </button>
        ) : null}
        {/* On a desktop "Yonimda" sits in the top panel. */}
        <button
          type="button"
          onClick={toggleNearMe}
          aria-pressed={nearMe}
          aria-label={t("map.nearMe")}
          className={cn(
            ctrlBtn,
            "rounded-xl lg:hidden",
            nearMe && "border-foreground bg-foreground text-background",
          )}
        >
          <Navigation className="size-4" aria-hidden />
        </button>
      </div>

      {/* Phone: the cards under the map, in step with the pins. `bottom-7`
          leaves the strip under them free for the tile credit, which the
          OSM licence requires to stay readable. */}
      {cards.length > 0 ? (
        <div
          ref={carouselRef}
          onScroll={onStripScroll}
          className="absolute inset-x-0 bottom-7 z-[1000] flex snap-x snap-mandatory scroll-px-3 [scrollbar-width:none] gap-2 overflow-x-auto px-3 lg:hidden [&::-webkit-scrollbar]:hidden"
        >
          {cards.map((j) => (
            <div
              key={j.id}
              data-card-id={j.id}
              className="w-[86%] max-w-sm shrink-0 snap-start"
            >
              <MapListRow
                job={j}
                exactLat={j.exactLat}
                exactLng={j.exactLng}
                active={activeId === j.id}
                className="shadow-[0_8px_24px_-10px_rgb(10_10_10/0.35)]"
              />
            </div>
          ))}
        </div>
      ) : null}

      {shown.length === 0 ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-0 z-[999] flex items-center justify-center p-6",
            listOpen && "lg:hidden",
          )}
        >
          <p className="bg-background text-foreground max-w-xs rounded-xl px-4 py-3 text-center text-sm font-medium shadow">
            {emptyMessage}
            {daily && !scope && !jobs.length && (
              <span className="text-muted-foreground mt-1 block text-xs font-normal">
                {t("map.dailyEmptyBody")}
              </span>
            )}
          </p>
        </div>
      ) : null}

      {status === "denied" && nearMe ? (
        <div className="text-muted-foreground bg-background absolute inset-x-3 right-16 bottom-[13rem] z-[1000] rounded-lg px-3 py-2 text-center text-sm shadow lg:inset-x-auto lg:top-auto lg:bottom-6 lg:left-1/2 lg:w-[420px] lg:-translate-x-1/2">
          {t("map.locationDenied")}
        </div>
      ) : null}

      {/* Phone: all filters in one sheet. */}
      {sheetOpen ? (
        <div className="fixed inset-0 z-[1300] flex items-end lg:hidden">
          <button
            type="button"
            aria-label={t("map.close")}
            onClick={() => setSheetOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("map.filters")}
            className="rise-in bg-background relative max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{t("map.filters")}</h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label={t("map.close")}
                className="hover:bg-muted flex size-10 items-center justify-center rounded-full"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mb-4 [@media(min-height:741px)]:hidden">
              {typeTabs}
            </div>
            {filterBody}
            {filterActions(true)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Chip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background text-foreground hover:border-foreground/40",
      )}
    >
      {label}
    </button>
  );
}
