"use client";

import "leaflet/dist/leaflet.css";

import L from "leaflet";
import { Minus, Navigation, Plus } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, TileLayer } from "react-leaflet";

import { useDocumentDark } from "@/lib/use-document-dark";

import { Link, useRouter } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";
import { salaryPill } from "@/lib/format";
import { jobLatLng } from "@/lib/uz-geo";

import {
  PinCardOverlay,
  usePinHover,
  type PinRating,
} from "../map/job-pin-card";
import { foldOverlaps } from "../map/pin-groups";
import { salaryPinIcon } from "../map/pin-icon";
import { mapTier } from "../map/tier";
import { LANDING_MAP_PIN_COUNT } from "./landing-map-shared";
import { LandingYandexMap } from "./landing-yandex-map";

// Tashkent — the map is anchored here and never panned (the whole spot is a
// landing showcase; interaction lives on /explore).
const TASHKENT: [number, number] = [41.3111, 69.2797];
const LANDING_ZOOM = 12;
// A *JavaScript API* key switches the engine to Yandex; empty → OSM/Leaflet
// (same contract as the /explore map in components/map/jobs-map-inner.tsx).
const YANDEX_KEY = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY;

type Labels = {
  chipNearMe: string;
  chipSalary: string;
  chipSchedule: string;
  /** Pre-formatted "N ta vakansiya" string — server can't pass a function
   * into a client component, so the caller resolves the ICU. */
  results: string;
  nearMeCta: string;
  youAreHere: string;
  pinHint: string;
  negotiable: string;
  zoomIn: string;
  zoomOut: string;
};

export type LandingMapLabels = Labels;

export default function LandingMapInner({
  jobs,
  labels,
  ratings,
}: {
  /** Already trimmed by pickLandingMapJobs on the server. */
  jobs: Job[];
  labels: Labels;
  /** Live average rating + review count per company id (hover card). */
  ratings?: Record<string, PinRating>;
}) {
  const router = useRouter();
  const locale = useLocale();
  const dark = useDocumentDark();
  const [yandexFailed, setYandexFailed] = useState(false);
  // The Leaflet instance, so the +/- buttons can actually drive it. Yandex
  // owns its own controls, so this stays null on that engine.
  const [map, setMap] = useState<L.Map | null>(null);
  const useYandex = !!YANDEX_KEY && !yandexFailed;
  // Hover preview card + click-through over the pins' data-job-id — the same
  // engine-agnostic delegation the /explore map uses.
  const goToJob = useCallback(
    (id: string) => router.push(`/jobs/${id}`),
    [router],
  );
  const { wrapRef, hover, api, handlers } = usePinHover(goToJob);
  // Stable identity: a fresh array every render would re-run the Yandex
  // marker effect on each hover re-render, recreating the hovered pin's DOM
  // under the cursor (and swallowing its mouseout — the card never closes).
  const pinned = useMemo(() => jobs.slice(0, LANDING_MAP_PIN_COUNT), [jobs]);
  // The live zoom, so pills that would overlap fold into one with "+N"
  // (as on /explore) and come apart as the visitor zooms in.
  const [zoom, setZoom] = useState(LANDING_ZOOM);
  useEffect(() => {
    if (!map) return;
    const sync = () => setZoom(map.getZoom());
    sync();
    map.on("zoomend", sync);
    return () => {
      map.off("zoomend", sync);
    };
  }, [map]);
  const groups = useMemo(
    () =>
      foldOverlaps(
        pinned.map((j) => ({ ...j, ...jobLatLng(j) })),
        (lat, lng) => L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lng), zoom),
      ),
    [pinned, zoom],
  );

  // Frame every pin comfortably inside the viewport — with only a few
  // salaried jobs, centering on Tashkent at a fixed zoom leaves the map
  // looking half-empty and stacks the pins under the "you are here" dot.
  const bounds = pinned.length
    ? L.latLngBounds(
        pinned.map((j) => {
          const p = jobLatLng(j);
          return [p.lat, p.lng] as [number, number];
        }),
      ).pad(0.35)
    : null;

  // The "you are here" dot lives at the DOM center rather than a real
  // lat/lng: the map may be framed anywhere in the city and it should
  // always read as "the viewer stands here" regardless.

  return (
    <div className="border-border relative overflow-hidden rounded-2xl border">
      <div
        ref={wrapRef}
        {...handlers}
        // `isolate` traps Leaflet's large internal z-indexes (panes up to
        // 700, our overlays 500-600) inside the map card so they can't stack
        // above page-level overlays like the mobile menu drawer (z-60).
        // 16:10 is ~190px tall on a phone: the chip row wraps onto the zoom
        // buttons and the count pill lands on "+". Phones get a portrait
        // frame with room for the chips, the zoom column and the CTA.
        className="relative isolate aspect-[4/5] w-full sm:aspect-[16/10]"
      >
        {useYandex ? (
          <LandingYandexMap
            jobs={pinned}
            negotiable={labels.negotiable}
            onPinClick={goToJob}
            hoverApi={api}
            onError={() => setYandexFailed(true)}
          />
        ) : (
          <MapContainer
            ref={setMap}
            {...(bounds
              ? { bounds, boundsOptions: { padding: [30, 30] } }
              : { center: TASHKENT, zoom: LANDING_ZOOM })}
            // Pannable and zoomable — the map used to be a frozen poster with
            // decorative +/- badges, which reads as broken ("why won't it
            // move?"). Wheel zoom stays OFF so scrolling the page over the map
            // is never hijacked; the +/- buttons and pinch cover zooming.
            scrollWheelZoom={false}
            dragging
            doubleClickZoom
            touchZoom
            boxZoom={false}
            keyboard
            zoomControl={false}
            // Attribution is required once the base map is actually explorable.
            attributionControl
            className="h-full w-full"
            // Light neutral while tiles load — the same quiet base as the
            // /explore map, so the white pills never sit on a black hole.
            style={{ background: dark ? "#1c1c1f" : "#EEEFEC" }}
          >
            <TileLayer
              key={dark ? "dark" : "light"}
              url={
                dark
                  ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                  : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
              }
              attribution="&copy; OpenStreetMap &copy; CARTO"
            />
            {groups.map(({ lead, also }) => (
              <Marker
                key={lead.id}
                position={[lead.lat, lead.lng]}
                icon={salaryPinIcon(
                  salaryPill(lead, locale) ?? labels.negotiable,
                  lead.id,
                  mapTier(lead.boostKind),
                  also,
                )}
              />
            ))}
          </MapContainer>
        )}

        {/* Hover preview — the mockup's card: logo, title, live rating,
            salary chip and one-tap apply. Shared with /explore. */}
        {hover
          ? (() => {
              const j = pinned.find((x) => x.id === hover.jobId);
              return j ? (
                <PinCardOverlay
                  hover={hover}
                  job={j}
                  rating={ratings?.[j.companyId]}
                />
              ) : null;
            })()
          : null}

        {/* "You are here" — DOM overlay so it always sits at the visual
            center regardless of how the map is framed. Blue dot + soft ring
            + speech-bubble caption. */}
        <div className="pointer-events-none absolute inset-0 z-[500]">
          <span
            aria-hidden
            className="absolute top-1/2 left-1/2 block size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2F6BFF] shadow-[0_0_0_5px_rgba(47,107,255,.22)] ring-[3px] ring-white"
          />
          <span className="dark:bg-card dark:text-foreground absolute top-1/2 left-1/2 mt-4 -translate-x-1/2 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-900 shadow-[0_4px_12px_-4px_rgb(10_10_10/0.25)] ring-1 ring-black/5 dark:ring-white/10">
            {labels.youAreHere}
          </span>
        </div>

        {/* Top row — decorative chips linking to /explore with the filter
            applied + a live result count pill on the right. */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[600] flex flex-wrap items-start gap-2 sm:inset-x-4 sm:top-4">
          <ChipLink href="/explore#near">{labels.chipNearMe}</ChipLink>
          <ChipLink href="/explore?minSalary=4000000">
            {labels.chipSalary}
          </ChipLink>
          <ChipLink href="/explore?schedule=2_2">
            {labels.chipSchedule}
          </ChipLink>

          <span className="ml-auto rounded-full bg-neutral-950 px-3 py-1.5 text-sm font-semibold text-white tabular-nums shadow-md">
            {labels.results}
          </span>
        </div>

        {/* Right-hand zoom column — real controls (they used to be inert
            decoration on a frozen map). Hidden on the Yandex engine, which
            ships its own. */}
        {map ? (
          <div className="absolute top-1/2 right-3 z-[600] flex -translate-y-1/2 flex-col gap-1.5 sm:right-4">
            <ZoomBadge label={labels.zoomIn} onClick={() => map.zoomIn()}>
              <Plus className="size-4" aria-hidden />
            </ZoomBadge>
            <ZoomBadge label={labels.zoomOut} onClick={() => map.zoomOut()}>
              <Minus className="size-4" aria-hidden />
            </ZoomBadge>
          </div>
        ) : null}

        {/* Bottom-right: "near me" primary — jumps to the live map. */}
        <Link
          href="/explore#near"
          className="dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90 absolute right-3 bottom-3 z-[600] inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2.5 text-sm font-semibold text-neutral-900 shadow-lg backdrop-blur transition-colors hover:bg-white sm:right-4 sm:bottom-4"
        >
          <Navigation className="size-4" aria-hidden />
          {labels.nearMeCta}
        </Link>
      </div>

      <div className="border-border text-muted-foreground dark:bg-card border-t bg-white px-4 py-2.5 text-center text-xs">
        {labels.pinHint}
      </div>
    </div>
  );
}

function ChipLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="dark:bg-card dark:text-foreground dark:hover:bg-muted pointer-events-auto rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold text-neutral-900 shadow-[0_4px_12px_-4px_rgb(10_10_10/0.25)] ring-1 ring-black/5 transition-colors hover:bg-neutral-50 dark:ring-white/10"
    >
      {children}
    </Link>
  );
}

function ZoomBadge({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="dark:bg-card dark:text-foreground dark:hover:bg-muted flex size-9 items-center justify-center rounded-xl bg-white text-neutral-800 shadow-md ring-1 ring-black/5 backdrop-blur transition-colors hover:bg-white dark:ring-white/10"
    >
      {children}
    </button>
  );
}
