"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import {
  List,
  Minus,
  Moon,
  Navigation,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";

import { categoryLabel } from "@/lib/category-label";
import { useDocumentDark } from "@/lib/use-document-dark";

import { HomePointButton } from "@/components/commute/home-point-button";
import { Link, useRouter } from "@/i18n/navigation";
import { COMMUTE_RADII_KM, kmTo } from "@/lib/commute";
import type { Job } from "@/lib/data/types";
import { salaryPill } from "@/lib/format";
import { haversineMeters, useUserLocation, type LatLng } from "@/lib/geo";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";
import { jobLatLng } from "@/lib/uz-geo";

import { PinCardOverlay, usePinHover } from "./job-pin-card";
import type { MapApi } from "./map-api";
import { MapListRow } from "./map-list-row";
import { dotPinIcon, salaryPinIcon } from "./pin-icon";
import { setActivePin } from "./pin-markup";
import { foldOverlaps } from "./pin-groups";
import { mapTier } from "./tier";
import { YandexMap } from "./yandex-map";

/** Average rating + review count per company id (map "by rating" facet). */
export type MapRatings = Record<string, { avg: number; count: number }>;

const TASHKENT: LatLng = { lat: 41.3111, lng: 69.2797 };
const NEAR_RADIUS_M = 10_000;
// Below this Leaflet zoom the pins collapse to plain dots, so a city-wide
// view isn't a wall of tags.
const DOT_ZOOM = 12;
const SALARY_FROM = 4_000_000; // "4 mln dan" chip
const TOP_RATED_MIN = 4; // avg rating for the top-rated facet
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
// A *JavaScript API* key switches the engine to Yandex; empty → OSM/Leaflet.
const YANDEX_KEY = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY;
// Light, low-contrast streets by default — the pins are the only strong
// marks on the map. The toggle switches to the dark basemap.
const TILES_LIGHT =
  "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
const TILES_DARK =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const TILES_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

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

/** Hands the Leaflet map to the parent as a [MapApi]; reports the zoom. */
function LeafletBridge({
  onApi,
  onZoom,
}: {
  onApi: (api: MapApi) => void;
  onZoom: (z: number) => void;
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
    });
    const report = () => onZoom(map.getZoom());
    report();
    map.on("zoomend", report);
    return () => {
      map.off("zoomend", report);
    };
  }, [map, onApi, onZoom]);
  return null;
}

export default function JobsMapInner({
  jobs,
  ratings,
  fullBleed = false,
}: {
  jobs: Job[];
  ratings?: MapRatings;
  /** Immersive mode (the /explore "map search"): wheel-zoom stays enabled. */
  fullBleed?: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations("explore");
  const tj = useTranslations("jobs");
  const tc = useTranslations("commute");
  const router = useRouter();
  const { point: home } = useHomePoint();
  const { loc, status, request } = useUserLocation();

  const [api, setApi] = useState<MapApi | null>(null);
  const [zoom, setZoom] = useState(home ? 13 : 11);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
  const useYandex = !!YANDEX_KEY && !yandexFailed;
  const hasRatings = ratings != null && Object.keys(ratings).length > 0;

  const carouselRef = useRef<HTMLDivElement>(null);

  // A pin on a phone selects its card; on a desktop it opens the vacancy
  // (the list beside the map already shows every card).
  const onPinClick = useCallback(
    (id: string) => {
      if (window.matchMedia("(min-width: 1024px)").matches) {
        router.push(`/jobs/${id}`);
        return;
      }
      setActiveId(id);
      const strip = carouselRef.current;
      const card = strip?.querySelector<HTMLElement>(
        `[data-card-id="${CSS.escape(id)}"]`,
      );
      if (strip && card) {
        strip.scrollTo({ left: card.offsetLeft - 12, behavior: "smooth" });
      }
    },
    [router],
  );
  const { wrapRef, hover, api: hoverApi, handlers } = usePinHover(onPinClick);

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

  // Vacancies at the very same address fold into one pin ("6 mln +1"),
  // led by the best-paid one; the others stay addressable for highlighting.
  // Pills that would overlap at this zoom fold into one with "+N".
  const pinGroups = useMemo(
    () =>
      foldOverlaps(shown, (lat, lng) =>
        L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lng), zoom),
      ),
    [shown, zoom],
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
  const lit = activeId ?? hover?.jobId ?? null;
  useEffect(() => {
    setActivePin(wrapRef.current, lit);
  }, [lit, listed, zoom, wrapRef]);

  // Phone strip: the card that settles in view selects its pin.
  const scrollTick = useRef<number | null>(null);
  function onStripScroll() {
    if (scrollTick.current != null) return;
    scrollTick.current = requestAnimationFrame(() => {
      scrollTick.current = null;
      const strip = carouselRef.current;
      const first = strip?.firstElementChild as HTMLElement | null;
      if (!strip || !first) return;
      const step = first.offsetWidth + 8;
      const job = listed[Math.round(strip.scrollLeft / step)];
      if (job && job.id !== activeId) {
        setActiveId(job.id);
        api?.panTo({ lat: job.lat, lng: job.lng });
      }
    });
  }

  const initial = home
    ? { to: home, zoom: 13 }
    : loc
      ? { to: loc, zoom: 13 }
      : null;

  // --- pieces shared by the desktop panel and the phone overlay ----------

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
          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );

  const typeTabs = (floating: boolean) => (
    <div
      role="tablist"
      aria-label={tj("jobType")}
      className={cn(
        floating ? "bg-card" : "bg-muted",
        "flex [scrollbar-width:none] gap-0.5 overflow-x-auto rounded-full p-1 [&::-webkit-scrollbar]:hidden",
      )}
    >
      {JOB_TYPES.map((jt) => (
        <button
          key={jt || "all"}
          type="button"
          role="tab"
          aria-selected={jobType === jt}
          onClick={() => setJobType(jt)}
          className={cn(
            "h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors",
            jobType === jt
              ? floating
                ? "bg-foreground text-background"
                : "bg-background text-foreground shadow-[0_1px_3px_rgb(10_10_10/0.12)]"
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

  const radiusSelect = home ? (
    <select
      aria-label={tc("radiusTitle")}
      value={radiusKm ?? ""}
      onChange={(e) =>
        setRadiusKm(e.target.value ? Number(e.target.value) : null)
      }
      className={cn(selectCls, "h-9 w-auto rounded-full")}
    >
      <option value="">{t("map.anyDistance")}</option>
      {COMMUTE_RADII_KM.map((km) => (
        <option key={km} value={km}>
          {tc("radiusWithin", { km })}
        </option>
      ))}
    </select>
  ) : null;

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

  const countLine = (
    <div className="flex items-center justify-between gap-3">
      <p className="text-foreground text-sm font-semibold">
        {t("map.results", { count: listed.length })}
      </p>
      {home ? (
        <div className="bg-muted flex rounded-full p-0.5 text-xs font-semibold">
          {[true, false].map((near) => (
            <button
              key={String(near)}
              type="button"
              aria-pressed={sortNearest === near}
              onClick={() => setSortNearest(near)}
              className={cn(
                "h-7 rounded-full px-3 transition-colors",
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
    "border-border bg-card text-foreground hover:bg-muted flex size-10 items-center justify-center border shadow-[0_2px_8px_rgb(10_10_10/0.12)] transition-colors";

  return (
    <div className="flex h-full w-full">
      {/* Desktop: the list beside the map. */}
      <aside className="border-border bg-background hidden w-[400px] shrink-0 flex-col border-r lg:flex xl:w-[440px]">
        <div className="border-border space-y-3 border-b p-4">
          {searchField}
          {typeTabs(false)}
          <div className="flex flex-wrap items-center gap-2">
            <HomePointButton className="min-h-9" />
            {radiusSelect}
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors",
                extraCount > 0
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-foreground hover:border-foreground/40",
              )}
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              {t("map.filters")}
              {extraCount > 0 ? ` · ${extraCount}` : ""}
            </button>
          </div>
          {moreOpen ? <div className="wizfade pt-1">{facets}</div> : null}
        </div>
        <div className="px-4 pt-3 pb-2">{countLine}</div>
        <ul className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
          {listed.map((j) => (
            <li key={j.id}>
              <MapListRow
                job={j}
                exactLat={j.exactLat}
                exactLng={j.exactLng}
                active={lit === j.id}
                onHover={setActiveId}
              />
            </li>
          ))}
          {listed.length === 0 ? (
            <li className="text-muted-foreground py-10 text-center text-sm">
              {located.length === 0
                ? t("map.emptyNoJobs")
                : t("map.emptyFiltered")}
            </li>
          ) : null}
        </ul>
      </aside>

      {/* The map. `isolate` keeps Leaflet panes and our z-[1000] controls
          from stacking above page-level overlays. */}
      <div
        ref={wrapRef}
        {...handlers}
        className="relative isolate h-full min-w-0 flex-1"
      >
        {useYandex ? (
          <YandexMap
            jobs={shown}
            loc={loc}
            home={home}
            homeLabel={tc("chipSet")}
            initial={initial}
            locale={locale}
            youAreHere={t("map.youAreHere")}
            negotiable={tj("negotiable")}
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
              url={mapDark ? TILES_DARK : TILES_LIGHT}
              attribution={TILES_ATTR}
            />
            <LeafletBridge onApi={setApi} onZoom={setZoom} />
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
            {pinGroups.map(({ lead, also }) => {
              const lit_ =
                lit === lead.id || (lit != null && also.includes(lit));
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
                  icon={
                    zoom < DOT_ZOOM
                      ? dotPinIcon(lead.id, mapTier(lead.boostKind))
                      : salaryPinIcon(
                          salaryPill(lead, locale) ?? tj("negotiable"),
                          lead.id,
                          mapTier(lead.boostKind),
                          also,
                        )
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
                "relative flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]",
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
              className="border-border bg-card text-foreground flex size-11 shrink-0 items-center justify-center rounded-xl border shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]"
            >
              <List className="size-[18px]" aria-hidden />
            </Link>
          </div>
          <div className="pointer-events-auto rounded-full shadow-[0_4px_16px_-4px_rgb(10_10_10/0.25)]">
            {typeTabs(true)}
          </div>
        </div>

        {/* Map controls: zoom, base map, near me. Above the phone strip. */}
        <div className="absolute right-3 bottom-[9.5rem] z-[1000] flex flex-col items-end gap-2 lg:right-5 lg:bottom-6">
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
          <button
            type="button"
            onClick={toggleNearMe}
            aria-pressed={nearMe}
            aria-label={t("map.nearMe")}
            className={cn(
              ctrlBtn,
              "rounded-xl",
              nearMe && "border-foreground bg-foreground text-background",
            )}
          >
            <Navigation className="size-4" aria-hidden />
          </button>
        </div>

        {/* Phone: the cards under the map, in step with the pins. `bottom-7`
            leaves the strip under them free for the tile credit, which the
            OSM licence requires to stay readable. */}
        {listed.length > 0 ? (
          <div
            ref={carouselRef}
            onScroll={onStripScroll}
            className="absolute inset-x-0 bottom-7 z-[1000] flex snap-x snap-mandatory scroll-px-3 [scrollbar-width:none] gap-2 overflow-x-auto px-3 lg:hidden [&::-webkit-scrollbar]:hidden"
          >
            {listed.map((j) => (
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
          <div className="text-muted-foreground bg-background absolute inset-x-3 top-32 z-[1000] rounded-lg px-3 py-2 text-center text-sm shadow lg:top-4">
            {t("map.locationDenied")}
          </div>
        ) : null}
      </div>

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
                            km == null
                              ? tc("radiusAny")
                              : tc("radiusWithin", { km })
                          }
                        />
                      ))
                    : null}
                </div>
              </div>
              {facets}
            </div>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="border-border h-12 flex-1 rounded-xl border text-sm font-semibold"
              >
                {t("map.reset")}
              </button>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="bg-foreground text-background h-12 flex-[2] rounded-xl text-sm font-semibold"
              >
                {t("map.showResults", { count: listed.length })}
              </button>
            </div>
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
        "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background text-foreground hover:border-foreground/40",
      )}
    >
      {label}
    </button>
  );
}
