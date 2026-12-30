import "leaflet/dist/leaflet.css";

import L from "leaflet";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";

import type { Job } from "@/lib/data/types";
import { groupNumber } from "@/lib/format";
import type { LatLng } from "@/lib/geo";
import { baseTiles } from "@/lib/map-tiles";

import { boundsOf, CLUSTER_MAX_ZOOM, gridCluster } from "./cluster";
import { cameraBox } from "@/lib/map-query";
import type { MapApi } from "./map-api";
import { clusterIcon, dotPinIcon, salaryPinIcon } from "./pin-icon";
import { RATE_HALF_WIDTH, setActivePin } from "./pin-markup";
import { foldOverlaps } from "./pin-groups";
import { useMapSalary } from "./map-pay";
import { mapTier } from "./tier";

type Located = Job & LatLng;

const TASHKENT: LatLng = { lat: 41.3111, lng: 69.2797 };

/** The Leaflet camera: zoom and the (padded) visible box. */
type LeafletView = {
  zoom: number;
  s: number;
  w: number;
  n: number;
  e: number;
};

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

function cameraFor(map: L.Map): MapApi {
  return {
    bounds: () => {
      const b = map.getBounds();
      return cameraBox(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    },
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
  };
}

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
    onApi(cameraFor(map));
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

/** The OpenStreetMap fallback owns its camera and marker clustering. */
export function LeafletMap({
  jobs,
  loc,
  home,
  initial,
  activeId,
  mapDark,
  wheelZoom,
  touchDrag = true,
  onApi,
}: {
  jobs: Located[];
  loc: LatLng | null;
  home: LatLng | null;
  initial: { to: LatLng; zoom: number } | null;
  activeId: string | null;
  mapDark: boolean;
  wheelZoom: boolean;
  /** Off inside a scrolling page: one finger scrolls it, two move the map. */
  touchDrag?: boolean;
  onApi: (api: MapApi) => void;
}) {
  const mapSalary = useMapSalary();
  const t = useTranslations("explore");
  const tc = useTranslations("commute");
  const map = useRef<L.Map | null>(null);
  const [view, setView] = useState<LeafletView | null>(null);
  // Leaflet engine: pins in view (plus margin), clustered at this zoom;
  // what stays single still folds same-address / overlapping pins ("+N").
  const zoom = view?.zoom ?? initial?.zoom ?? 11;
  const leafletMarks = useMemo(() => {
    const inView = view
      ? jobs.filter(
          (j) =>
            j.lat >= view.s &&
            j.lat <= view.n &&
            j.lng >= view.w &&
            j.lng <= view.e,
        )
      : jobs;
    const project = (lat: number, lng: number) =>
      L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lng), zoom);
    const { clusters, singles } =
      zoom >= CLUSTER_MAX_ZOOM
        ? { clusters: [], singles: inView }
        : gridCluster(inView, project);
    return { clusters, pins: foldOverlaps(singles, project, RATE_HALF_WIDTH) };
  }, [view, jobs, zoom]);

  useEffect(() => {
    setActivePin(map.current?.getContainer() ?? null, activeId);
  }, [activeId, leafletMarks]);

  function zoomIntoCluster(members: Located[], at: LatLng) {
    if (!map.current) return;
    const api = cameraFor(map.current);
    const bounds = boundsOf(members);
    if (bounds) api.fitBounds(bounds);
    else api.panTo(at, Math.min(zoom + 3, 18));
  }

  return (
    <MapContainer
      ref={map}
      center={
        initial
          ? [initial.to.lat, initial.to.lng]
          : [TASHKENT.lat, TASHKENT.lng]
      }
      zoom={initial ? initial.zoom : 11}
      scrollWheelZoom={wheelZoom}
      dragging={touchDrag || !L.Browser.mobile}
      zoomControl={false}
      className="h-full w-full"
    >
      <TileLayer key={mapDark ? "dark" : "light"} {...baseTiles(mapDark)} />
      <LeafletBridge onApi={onApi} onView={setView} />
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
        const highlighted =
          activeId === lead.id || (activeId != null && also.includes(activeId));
        const pill = mapSalary(lead);
        const tier = mapTier(lead.boostKind);
        return (
          <Marker
            key={lead.id}
            position={[lead.lat, lead.lng]}
            // The pin's name for screen readers (a dot pin has no
            // text of its own; a salary pin only its pay).
            title={[
              `${lead.title}${also.length ? ` +${also.length}` : ""}`,
              pill,
            ]
              .filter(Boolean)
              .join(" · ")}
            zIndexOffset={highlighted ? 1000 : 0}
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
  );
}
