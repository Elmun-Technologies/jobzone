"use client";

import { useEffect, useRef } from "react";

import { useSiteConfig } from "@/components/site-config/site-config-provider";
import type { Job } from "@/lib/data/types";
import type { LatLng } from "@/lib/geo";
import { salaryPill } from "@/lib/format";
import { loadYmaps, type YmapsMap } from "@/lib/yandex-maps-loader";

import type { PinHoverApi } from "./job-pin-card";
import type { MapApi } from "./map-api";
import { pinClass, SALARY_PIN_SHAPE, salaryPinMarkup } from "./pin-markup";
import { mapTier } from "./tier";

const TASHKENT: [number, number] = [41.3111, 69.2797];

type Located = Job & { lat: number; lng: number };

/**
 * Yandex Maps (JS API v2.1) renderer for /explore — the same quiet salary
 * pills as the Leaflet fallback, on Yandex cartography. Only mounted when a
 * JS-API key is present; any load/init failure calls `onError` so the parent
 * falls back to the OSM map.
 *
 * The camera is the parent's: it gets a [MapApi] once the map exists and
 * moves it from there (home, GPS, the selected card), so a filter change
 * never yanks the view. Hover and click come through each placemark's own
 * ymaps events (Yandex captures pointer events in its own pane, so DOM
 * delegation never fires here).
 */
export function YandexMap({
  jobs,
  loc,
  home = null,
  homeLabel = "",
  initial,
  locale,
  youAreHere,
  negotiable,
  wheelZoom = true,
  onPinClick,
  hoverApi,
  onApi,
  onError,
}: {
  jobs: Located[];
  loc: LatLng | null;
  /** The seeker's home point, drawn as a house pin. */
  home?: LatLng | null;
  homeLabel?: string;
  /** First camera position; later moves go through [onApi]. */
  initial: { to: LatLng; zoom: number } | null;
  locale: string;
  youAreHere: string;
  /** Pill text for a job without a stated salary. */
  negotiable: string;
  wheelZoom?: boolean;
  onPinClick: (jobId: string) => void;
  hoverApi: PinHoverApi;
  onApi: (api: MapApi) => void;
  onError: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<YmapsMap | null>(null);
  // Keep the latest callbacks without making them marker-effect dependencies
  // (the parent passes fresh closures each render).
  const onErrorRef = useRef(onError);
  const onPinClickRef = useRef(onPinClick);
  const hoverApiRef = useRef(hoverApi);
  const onApiRef = useRef(onApi);
  const initialRef = useRef(initial);
  useEffect(() => {
    onErrorRef.current = onError;
    onPinClickRef.current = onPinClick;
    hoverApiRef.current = hoverApi;
    onApiRef.current = onApi;
  }, [onError, onPinClick, hoverApi, onApi]);
  const lang = locale === "en" ? "en_US" : "ru_RU";
  const { yandexMapsKey } = useSiteConfig();

  useEffect(() => {
    let cancelled = false;
    loadYmaps(lang, yandexMapsKey)
      .then((ymaps) => {
        if (cancelled || !el.current) return;
        if (!map.current) {
          const start = initialRef.current;
          const m = new ymaps.Map(
            el.current,
            {
              center: start ? [start.to.lat, start.to.lng] : TASHKENT,
              zoom: start ? start.zoom : 11,
              // No default controls — the parent draws its own zoom and
              // location buttons, the same for both engines.
              controls: [],
            },
            { suppressMapOpenBlock: true },
          );
          if (!wheelZoom) m.behaviors.disable("scrollZoom");
          map.current = m;
          onApiRef.current({
            zoomBy: (d) => m.setZoom(m.getZoom() + d, { duration: 200 }),
            panTo: (p, zoom) => {
              if (zoom != null && zoom !== m.getZoom()) {
                m.setCenter([p.lat, p.lng], zoom, { duration: 300 });
              } else {
                m.panTo([p.lat, p.lng], { flying: false, duration: 300 });
              }
            },
          });
        }

        // One layout class for every pin — per-pin text comes in via
        // properties, which Yandex's template substitution HTML-escapes.
        const PinLayout = ymaps.templateLayoutFactory.createClass(
          salaryPinMarkup({
            pill: "$[properties.pill]",
            jobId: "$[properties.jobId]",
            cls: "$[properties.pinClass]",
          }),
        );

        map.current.geoObjects.removeAll();

        // `iconShape` gives the clusterer the pill's bounds (without it, it
        // drew a stray count badge over every pill). Co-located or
        // overlapping jobs collapse into one count bubble that expands on
        // click; a lone job keeps its pill.
        const placemarks = jobs.map((job) => {
          const pm = new ymaps.Placemark(
            [job.lat, job.lng],
            {
              pill: salaryPill(job, locale) ?? negotiable,
              jobId: job.id,
              pinClass: pinClass(mapTier(job.boostKind)),
            },
            { iconLayout: PinLayout, iconShape: SALARY_PIN_SHAPE },
          );
          pm.events.add("mouseenter", () =>
            hoverApiRef.current.openByJobId(job.id),
          );
          pm.events.add("mouseleave", () =>
            hoverApiRef.current.scheduleClose(),
          );
          pm.events.add("click", () => onPinClickRef.current(job.id));
          return pm;
        });
        if (ymaps.Clusterer) {
          const clusterer = new ymaps.Clusterer({
            preset: "islands#invertedBlackClusterIcons",
            groupByCoordinates: true,
            minClusterSize: 2,
            gridSize: 48,
            clusterDisableClickZoom: false,
          });
          clusterer.add(placemarks);
          map.current.geoObjects.add(clusterer);
        } else {
          for (const p of placemarks) map.current.geoObjects.add(p);
        }

        if (loc) {
          map.current.geoObjects.add(
            new ymaps.Placemark(
              [loc.lat, loc.lng],
              { balloonContent: youAreHere },
              { preset: "islands#blueCircleDotIcon" },
            ),
          );
        }
        if (home) {
          map.current.geoObjects.add(
            new ymaps.Placemark(
              [home.lat, home.lng],
              { hintContent: homeLabel },
              { preset: "islands#blackHomeCircleIcon", zIndex: 1000 },
            ),
          );
        }
      })
      .catch((e) => {
        console.error("Yandex map failed, falling back to OSM", e);
        if (!cancelled) onErrorRef.current();
      });
    return () => {
      cancelled = true;
    };
  }, [
    jobs,
    loc,
    home,
    homeLabel,
    lang,
    locale,
    negotiable,
    youAreHere,
    wheelZoom,
    yandexMapsKey,
  ]);

  useEffect(() => {
    return () => {
      map.current?.destroy();
      map.current = null;
    };
  }, []);

  return <div ref={el} className="relative z-0 h-full w-full" />;
}
