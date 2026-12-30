"use client";

import { useEffect, useRef } from "react";

import { useSiteConfig } from "@/components/site-config/site-config-provider";
import type { Job } from "@/lib/data/types";
import type { LatLng } from "@/lib/geo";
import {
  loadYmaps,
  type YmapsClusterer,
  type YmapsMap,
  type YmapsObject,
} from "@/lib/yandex-maps-loader";

import { CLUSTER_CELL_PX } from "./cluster";
import type { PinHoverApi } from "./job-pin-card";
import { cameraBox } from "@/lib/map-query";
import type { MapApi } from "./map-api";
import {
  clusterMarkup,
  clusterRadius,
  clusterSize,
  DOT_PIN_SHAPE,
  dotPinMarkup,
  escHtml,
  pinClass,
  SALARY_PIN_SHAPE,
  salaryPinMarkup,
} from "./pin-markup";
import { mapJobHref, useMapSalary } from "./map-pay";
import { mapTier } from "./tier";

const TASHKENT: [number, number] = [41.3111, 69.2797];

type Located = Job & { lat: number; lng: number };

/**
 * Yandex Maps (JS API v2.1) renderer for /explore — the same volt salary
 * bubbles, no-salary dots and ink clusters as the Leaflet fallback, on
 * Yandex cartography (its own `Clusterer`, free with the JS API key). Only
 * mounted when a JS-API key is present; any load/init failure calls
 * `onError` so the parent falls back to the OSM map.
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
  activeId = null,
  wheelZoom = true,
  touchDrag = true,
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
  /** The selected / hovered vacancy: its pin is raised above its neighbours. */
  activeId?: string | null;
  wheelZoom?: boolean;
  /** Off inside a scrolling page: one finger scrolls it, two move the map. */
  touchDrag?: boolean;
  onPinClick: (jobId: string) => void;
  hoverApi: PinHoverApi;
  onApi: (api: MapApi) => void;
  onError: () => void;
}) {
  const mapSalary = useMapSalary();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<YmapsMap | null>(null);
  const placemarks = useRef(new Map<string, YmapsObject>());
  // Keep the latest callbacks without making them marker-effect dependencies
  // (the parent passes fresh closures each render).
  const onErrorRef = useRef(onError);
  const onPinClickRef = useRef(onPinClick);
  const hoverApiRef = useRef(hoverApi);
  const onApiRef = useRef(onApi);
  const initialRef = useRef(initial);
  const activeRef = useRef(activeId);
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
          if (!touchDrag && matchMedia("(pointer: coarse)").matches)
            m.behaviors.disable("drag");
          map.current = m;
          onApiRef.current({
            bounds: () => {
              const [sw, ne] = m.getBounds();
              return cameraBox(sw[0], sw[1], ne[0], ne[1]);
            },
            zoomBy: (d) => m.setZoom(m.getZoom() + d, { duration: 200 }),
            panTo: (p, zoom) => {
              if (zoom != null && zoom !== m.getZoom()) {
                m.setCenter([p.lat, p.lng], zoom, { duration: 300 });
              } else {
                m.panTo([p.lat, p.lng], { flying: false, duration: 300 });
              }
            },
            fitBounds: (b) =>
              m.setBounds(b, {
                checkZoomRange: true,
                zoomMargin: 48,
                duration: 300,
              }),
          });
        }

        // One layout class per pin kind — per-pin text comes in via
        // properties, which Yandex's template substitution HTML-escapes.
        const PinLayout = ymaps.templateLayoutFactory.createClass(
          salaryPinMarkup({
            pill: "$[properties.pill]",
            jobId: "$[properties.jobId]",
            cls: "$[properties.pinClass]",
          }),
        );
        const DotLayout = ymaps.templateLayoutFactory.createClass(
          dotPinMarkup({
            jobId: "$[properties.jobId]",
            cls: "$[properties.pinClass]",
          }),
        );
        const ClusterLayout = ymaps.templateLayoutFactory.createClass(
          clusterMarkup({
            count: "{{ properties.geoObjects.length }}",
            size: "{{ properties.clusterSize }}",
          }),
        );

        map.current.geoObjects.removeAll();
        placemarks.current.clear();

        // `iconShape` gives the clusterer each pin's real bounds (without
        // it, it drew a stray count badge over every pin). A pin's own click
        // selects its card; the balloon fields below are only what a
        // same-address cluster lists when it cannot zoom apart any further.
        const pms = jobs.map((job) => {
          const pill = mapSalary(job);
          const title = escHtml(job.title);
          const pm = new ymaps.Placemark(
            [job.lat, job.lng],
            {
              pill: pill ?? "",
              jobId: job.id,
              pinClass: pinClass(mapTier(job.boostKind)),
              clusterCaption: pill ? `${title} · ${escHtml(pill)}` : title,
              balloonContentBody: `<a href="/${locale}${mapJobHref(job)}"><b>${title}</b></a><br>${escHtml(job.companyName)}${
                pill ? ` · ${escHtml(pill)}` : ""
              }`,
            },
            {
              iconLayout: pill ? PinLayout : DotLayout,
              iconShape: pill ? SALARY_PIN_SHAPE : DOT_PIN_SHAPE,
              openBalloonOnClick: false,
              hasHint: false,
              zIndexHover: 900,
              // Marker rebuilds finish after the selection effect.
              zIndex: activeRef.current === job.id ? 800 : 0,
            },
          );
          pm.events.add("mouseenter", () =>
            hoverApiRef.current.openByJobId(job.id),
          );
          pm.events.add("mouseleave", () =>
            hoverApiRef.current.scheduleClose(),
          );
          pm.events.add("click", () => onPinClickRef.current(job.id));
          placemarks.current.set(job.id, pm);
          return pm;
        });
        if (ymaps.Clusterer) {
          const clusterer: YmapsClusterer = new ymaps.Clusterer({
            clusterIconLayout: ClusterLayout,
            clusterIconShape: {
              type: "Circle",
              coordinates: [0, 0],
              radius: clusterRadius("m"),
            },
            // Nearby pins fold, not only same-address ones (the old
            // `groupByCoordinates: true` left the city centre a heap).
            groupByCoordinates: false,
            minClusterSize: 2,
            gridSize: CLUSTER_CELL_PX,
            // A click zooms in until the cluster comes apart; one address
            // that never comes apart opens the list of its vacancies.
            clusterDisableClickZoom: false,
            clusterHideIconOnBalloonOpen: false,
            zoomMargin: 48,
            hasHint: false,
          });
          // Size the bubble (and its hit area) by how many it holds.
          const base = clusterer.createCluster.bind(clusterer);
          clusterer.createCluster = (center, geoObjects) => {
            const c = base(center, geoObjects);
            const size = clusterSize(geoObjects.length);
            c.properties.set("clusterSize", size);
            c.options.set("iconShape", {
              type: "Circle",
              coordinates: [0, 0],
              radius: clusterRadius(size),
            });
            return c;
          };
          clusterer.add(pms);
          map.current.geoObjects.add(clusterer);
        } else {
          for (const p of pms) map.current.geoObjects.add(p);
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
    mapSalary,
    loc,
    home,
    homeLabel,
    lang,
    locale,
    youAreHere,
    wheelZoom,
    touchDrag,
    yandexMapsKey,
  ]);

  // Raise the selected pin above its neighbours (Yandex stacks each
  // placemark in its own pane element, so CSS z-index cannot do it).
  useEffect(() => {
    activeRef.current = activeId;
    if (!activeId) return;
    const pins = placemarks.current;
    pins.get(activeId)?.options.set("zIndex", 800);
    return () => pins.get(activeId)?.options.set("zIndex", 0);
  }, [activeId]);

  useEffect(() => {
    return () => {
      map.current?.destroy();
      map.current = null;
    };
  }, []);

  return <div ref={el} className="relative z-0 h-full w-full" />;
}
