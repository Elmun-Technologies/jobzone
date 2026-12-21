"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import {
  List,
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
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { useSiteConfig } from "@/components/site-config/site-config-provider";
import { baseTiles } from "@/lib/map-tiles";

import { categoryLabel } from "@/lib/category-label";
import { useDocumentDark } from "@/lib/use-document-dark";

import { HomePointButton } from "@/components/commute/home-point-button";
import { Link } from "@/i18n/navigation";
import { COMMUTE_RADII_KM, kmTo } from "@/lib/commute";
import type { Job } from "@/lib/data/types";
import { groupNumber, salaryPill } from "@/lib/format";
import { haversineMeters, useUserLocation, type LatLng } from "@/lib/geo";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";
import { jobLatLng } from "@/lib/uz-geo";

import { boundsOf, CLUSTER_MAX_ZOOM, gridCluster } from "./cluster";
import { PinCardOverlay, usePinHover } from "./job-pin-card";
import type { MapApi } from "./map-api";
import { LIST_PAGE, mapHeading, visibleCards } from "./map-heading";
import { MapListRow } from "./map-list-row";
import { clusterIcon, dotPinIcon, salaryPinIcon } from "./pin-icon";
import { setActivePin } from "./pin-markup";
import { foldOverlaps } from "./pin-groups";
import { mapTier } from "./tier";
import { YandexMap } from "./yandex-map";

/** Average rating + review count per company id (map "by rating" facet). */
export type MapRatings = Record<string, { avg: number; count: number }>;

const TASHKENT: LatLng = { lat: 41.3111, lng: 69.2797 };
const NEAR_RADIUS_M = 10_000;
const SALARY_FROM = 4_000_000; // "4 mln dan" chip
const TOP_RATED_MIN = 4; // avg rating for the top-rated facet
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
// A *JavaScript API* key (admin Integratsiyalar → useSiteConfig) switches the
// engine to Yandex; empty → OSM/Leaflet.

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

/** The Leaflet camera: zoom and the (padded) visible box. */
type LeafletView = {
  zoom: number;
  s: number;
  w: number;
  n: number;
  e: number;
};

/** Zoom that frames a radius around home. */
function zoomForRadius(km: number | null): number {
  if (km == null) return 13;
  if (km <= 2) return 14;
  if (km <= 5) return 13;
  if (km <= 10) return 12;
  return 11;
}

const meIcon = L.divIcon({
  className: "",
  html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;
    transform:translate(-50%,-50%);background:#2F6BFF;border:3px solid #fff;
    box-shadow:0 0 0 4px rgba(47,107,255,.25)"></span>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
});

const homeIcon = L.divIcon({
  className: "",
  html: `<span style="display:flex;align-items:center;justify-content:center;
    width:32px;height:32px;border-radius:9999px;transform:translate(-50%,-50%);
    background:#0A0A0A;border:2px solid #fff;box-shadow:0 2px 8px rgba(10,10,10,.35)">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff"
      stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>
    </svg></span>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
});

/** Hands the Leaflet map to the parent as a [MapApi]; reports the camera. */
function LeafletBridge({
  onApi,
  onView,
}: {
  onApi: (api: MapApi) => void;
  onView: (v: LeafletView) => void;
}) {
  const map = useMap();
  useEffect(() => {
    onApi({
      zoomBy: (d) => map.setZoom(map.getZoom() + d),
      panTo: (p, zoom) => {
        if (zoom != null && zoom !== map.getZoom()) {
          map.flyTo([p.lat, p.lng], zoom, { duration: 0.6 });
        } else {
          map.panTo([p.lat, p.lng], { duration: 0.35 });
        }
      },
      fitBounds: (b) =>
        map.flyToBounds(b, { padding: [48, 48], duration: 0.5, maxZoom: 17 }),
    });
    // A third of a screen of margin, so a short pan doesn't pop pins in.
    const report = () => {
      const b = map.getBounds().pad(0.35);
      onView({
        zoom: map.getZoom(),
        s: b.getSouth(),
        w: b.getWest(),
        n: b.getNorth(),
        e: b.getEast(),
      });
    };
    report();
    map.on("moveend", report);
    return () => {
      map.off("moveend", report);
    };
  }, [map, onApi, onView]);
  return null;
}

export default function JobsMapInner({
  jobs,
  total,
  ratings,
  fullBleed = false,
}: {
  jobs: Job[];
  /** Open vacancies in all; the map may hold fewer (MAP_JOB_CAP). */
  total: number;
  ratings?: MapRatings;
  /** Immersive mode (the /explore "map search"): wheel-zoom stays enabled. */
  fullBleed?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("explore");
  const tj = useTranslations("jobs");
  const tc = useTranslations("commute");
  const { point: home } = useHomePoint();
  const { loc, status, request } = useUserLocation();

  const [api, setApi] = useState<MapApi | null>(null);
  const [view, setView] = useState<LeafletView | null>(null);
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

  const [query, setQuery] = useState("");
  const [jobType, setJobType] = useState("");
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [nearMe, setNearMe] = useState(false);
  const [category, setCategory] = useState("");
  const [company, setCompany] = useState("");
  const [topRated, setTopRated] = useState(false);
  const [salaryOn, setSalaryOn] = useState(false);
  const [schedule22, setSchedule22] = useState(false);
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
  } = usePinHover(onPinClick, 88);

  const located = useMemo<Located[]>(
    () =>
      // Every job resolves to a point (exact pin, city centroid, or Tashkent),
      // so an open job is never dropped from the map.
      jobs.map((j) => {
        const pos = jobLatLng(j);
        return {
          ...j,
          lat: pos.lat,
          lng: pos.lng,
          exactLat: j.lat,
          exactLng: j.lng,
          distance: loc ? haversineMeters(loc, pos) : null,
          homeKm: kmTo(home, j.lat, j.lng),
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

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      located.filter((j) => {
        if (
          q &&
          !j.title.toLowerCase().includes(q) &&
          !j.companyName.toLowerCase().includes(q) &&
          !(j.categoryName ?? "").toLowerCase().includes(q)
        ) {
          return false;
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
        if (salaryOn && (j.salaryMax ?? j.salaryMin ?? 0) < SALARY_FROM) {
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

  // Leaflet engine: pins in view (plus margin), clustered at this zoom;
  // what stays single still folds same-address / overlapping pins ("+N").
  const zoom = view?.zoom ?? (home ? 13 : 11);
  const leafletMarks = useMemo(() => {
    if (useYandex) return { clusters: [], pins: [] };
    const inView = view
      ? shown.filter(
          (j) =>
            j.lat >= view.s &&
            j.lat <= view.n &&
            j.lng >= view.w &&
            j.lng <= view.e,
        )
      : shown;
    const project = (lat: number, lng: number) =>
      L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lng), zoom);
    const { clusters, singles } =
      zoom >= CLUSTER_MAX_ZOOM
        ? { clusters: [], singles: inView }
        : gridCluster(inView, project);
    return { clusters, pins: foldOverlaps(singles, project) };
  }, [useYandex, view, shown, zoom]);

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
    filtered: !!q || !!jobType || sheetCount > 0,
  });

  function resetFilters() {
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

  // Camera: home framed to the radius; GPS while "near me" is on.
  useEffect(() => {
    if (api && home && !nearMe) api.panTo(home, zoomForRadius(radiusKm));
  }, [api, home, radiusKm, nearMe]);
  useEffect(() => {
    if (api && loc && (nearMe || !home)) api.panTo(loc, 13);
  }, [api, loc, nearMe, home]);

  // The ink pin follows the hovered row / selected card / hovered pin.
  const lit = rowHoverId ?? activeId ?? hover?.jobId ?? null;
  useEffect(() => {
    setActivePin(wrapRef.current, lit);
  }, [lit, leafletMarks, wrapRef]);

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

  function zoomIntoCluster(members: Located[], at: LatLng) {
    const b = boundsOf(members);
    if (b) api?.fitBounds(b);
    else api?.panTo(at, Math.min(zoom + 3, 18));
  }

  const initial = home
    ? { to: home, zoom: 13 }
    : loc
      ? { to: loc, zoom: 13 }
      : null;

  // --- pieces shared by the desktop panels and the phone overlay ---------

  const floatShadow = "shadow-[0_6px_20px_-6px_rgb(10_10_10/0.3)]";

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
        <Chip
          active={salaryOn}
          onClick={() => setSalaryOn((v) => !v)}
          label={t("map.salaryFrom")}
        />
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

  const headingBlock = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0" aria-live="polite">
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
    <div className="relative h-full w-full">
      {/* The map fills the whole area; every control floats over it.
          `isolate` keeps Leaflet panes and our z-[1000] controls from
          stacking above page-level overlays. */}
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
          <MapContainer
            center={
              initial
                ? [initial.to.lat, initial.to.lng]
                : [TASHKENT.lat, TASHKENT.lng]
            }
            zoom={initial ? initial.zoom : 11}
            scrollWheelZoom={fullBleed}
            zoomControl={false}
            className="h-full w-full"
          >
            <TileLayer
              key={mapDark ? "dark" : "light"}
              {...baseTiles(mapDark)}
            />
            <LeafletBridge onApi={setApi} onView={setView} />
            {loc ? (
              <Marker
                position={[loc.lat, loc.lng]}
                icon={meIcon}
                title={t("map.youAreHere")}
              >
                <Popup>{t("map.youAreHere")}</Popup>
              </Marker>
            ) : null}
            {home ? (
              <Marker
                position={[home.lat, home.lng]}
                icon={homeIcon}
                title={tc("chipSet")}
                zIndexOffset={500}
              >
                <Popup>{tc("chipSet")}</Popup>
              </Marker>
            ) : null}
            {leafletMarks.clusters.map((c) => (
              <Marker
                key={`c:${c.key}`}
                position={[c.lat, c.lng]}
                icon={clusterIcon(c.members.length)}
                title={t("map.cluster", {
                  count: groupNumber(c.members.length),
                  num: c.members.length,
                })}
                zIndexOffset={300}
                riseOnHover
                eventHandlers={{
                  click: () => zoomIntoCluster(c.members, c),
                }}
              />
            ))}
            {leafletMarks.pins.map(({ lead, also }) => {
              const lit_ =
                lit === lead.id || (lit != null && also.includes(lit));
              const pill = salaryPill(lead, locale);
              const tier = mapTier(lead.boostKind);
              return (
                <Marker
                  key={lead.id}
                  position={[lead.lat, lead.lng]}
                  // The pin's name for screen readers (a dot pin has no
                  // text of its own; a salary pin only its pay).
                  title={
                    also.length > 0
                      ? `${lead.title} +${also.length}`
                      : lead.title
                  }
                  zIndexOffset={lit_ ? 1000 : 0}
                  riseOnHover
                  icon={
                    pill
                      ? salaryPinIcon(pill, lead.id, tier, also)
                      : dotPinIcon(lead.id, tier, also)
                  }
                />
              );
            })}
          </MapContainer>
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
          <div className="w-64 shrink-0 xl:w-80">{searchField}</div>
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
                {located.length === 0
                  ? t("map.emptyNoJobs")
                  : t("map.emptyFiltered")}
              </li>
            ) : null}
          </ul>
        </aside>
      ) : null}

      {/* Phone: search, filters and type tabs float over the map. */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[1000] space-y-2 px-3 lg:hidden">
        <div className="pointer-events-auto flex gap-2 rounded-2xl">
          <div className="flex-1 rounded-xl shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]">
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
            href="/jobs"
            aria-label={t("listView")}
            className="border-border bg-card text-foreground focus-visible:ring-ring flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)] outline-none focus-visible:ring-2"
          >
            <List className="size-[18px]" aria-hidden />
          </Link>
        </div>
        <div className="pointer-events-auto rounded-full shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]">
          {typeTabs}
        </div>
      </div>

      {/* Map controls: zoom, base map, near me. Above the phone strip. */}
      <div className="absolute right-3 bottom-[9.5rem] z-[1000] flex flex-col items-end gap-2 lg:right-4 lg:bottom-6">
        <div className="flex flex-col overflow-hidden rounded-xl">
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
        <div className="pointer-events-none absolute inset-0 z-[999] flex items-center justify-center p-6 lg:hidden">
          <p className="bg-background text-foreground max-w-xs rounded-xl px-4 py-3 text-center text-sm font-medium shadow">
            {located.length === 0
              ? t("map.emptyNoJobs")
              : t("map.emptyFiltered")}
          </p>
        </div>
      ) : null}

      {status === "denied" && nearMe ? (
        <div className="text-muted-foreground bg-background absolute inset-x-3 top-32 z-[1000] rounded-lg px-3 py-2 text-center text-sm shadow lg:inset-x-auto lg:top-auto lg:bottom-6 lg:left-1/2 lg:w-[420px] lg:-translate-x-1/2">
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
