// Shared Yandex Maps JS API (v2.1) script loader. Used by both the read-only
// display map (components/map/yandex-map.tsx) and the location picker
// (components/map/yandex-location-picker.tsx) so only one <script> tag is
// ever injected regardless of which one mounts first.
//
// The key is the *JavaScript API* key from the admin panel (Integratsiyalar →
// yandex_maps_key, env NEXT_PUBLIC_YANDEX_MAPS_API_KEY as a fallback), handed
// to the client through the site config (useSiteConfig().yandexMapsKey).

/** Minimal typed surface of the bits of the Yandex JS API (v2.1) we touch. */
export type YmapsEvent = { get: (k: string) => unknown };
export type YmapsGeoObject = {
  geometry: { getCoordinates: () => [number, number] } | null;
  getLocalities?: () => string[];
  getAdministrativeAreas?: () => string[];
  getThoroughfare?: () => string;
  getPremiseNumber?: () => string;
  getAddressLine?: () => string;
};
export type YmapsGeocodeResult = {
  geoObjects: { get: (i: number) => YmapsGeoObject | null };
};
export type YmapsObject = {
  events: { add: (t: string, f: (e: YmapsEvent) => void) => void };
  geometry: { getCoordinates: () => [number, number] };
  properties: {
    get: (k: string) => unknown;
    set: (k: string, v: unknown) => void;
  };
  options: { set: (k: string, v: unknown) => void };
};
/** A cluster manager — groups nearby placemarks into count bubbles. */
export type YmapsClusterer = {
  add: (o: YmapsObject | YmapsObject[]) => void;
  removeAll: () => void;
  /** Builds each cluster's placemark; may be overridden per instance. */
  createCluster: (
    center: [number, number],
    geoObjects: YmapsObject[],
  ) => YmapsObject;
};
export type YmapsMap = {
  geoObjects: {
    add: (o: YmapsObject | YmapsClusterer) => void;
    remove: (o: YmapsObject | YmapsClusterer) => void;
    removeAll: () => void;
  };
  events: { add: (t: string, f: (e: YmapsEvent) => void) => void };
  behaviors: {
    disable: (name: string) => void;
    enable: (name: string) => void;
  };
  controls: { add: (name: string, opts?: Record<string, unknown>) => void };
  setCenter: (
    c: [number, number],
    zoom?: number,
    opts?: Record<string, unknown>,
  ) => void;
  getBounds: () => [[number, number], [number, number]];
  getZoom: () => number;
  setZoom: (zoom: number, opts?: Record<string, unknown>) => void;
  panTo: (c: [number, number], opts?: Record<string, unknown>) => unknown;
  setBounds: (
    bounds: [[number, number], [number, number]],
    opts?: Record<string, unknown>,
  ) => void;
  destroy: () => void;
};
export type YmapsApi = {
  ready: (cb: () => void) => void;
  Map: new (
    el: HTMLElement,
    state: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ) => YmapsMap;
  Placemark: new (
    coords: [number, number],
    props: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ) => YmapsObject;
  Clusterer?: new (opts?: Record<string, unknown>) => YmapsClusterer;
  geocode: (
    request: string | [number, number],
    opts?: Record<string, unknown>,
  ) => Promise<YmapsGeocodeResult>;
  templateLayoutFactory: {
    createClass: (tpl: string, overrides?: Record<string, unknown>) => unknown;
  };
};

declare global {
  interface Window {
    ymaps?: YmapsApi;
  }
}

let loader: Promise<YmapsApi> | null = null;

/** Load the Yandex JS API once; reject (→ OSM fallback) on failure/timeout. */
export function loadYmaps(
  lang: string,
  apiKey: string | null,
): Promise<YmapsApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("no window"));
  }
  if (!apiKey) return Promise.reject(new Error("no yandex key"));
  if (window.ymaps) return Promise.resolve(window.ymaps);
  if (!loader) {
    loader = new Promise<YmapsApi>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(
        apiKey,
      )}&lang=${lang}`;
      s.async = true;
      s.onerror = () => reject(new Error("yandex script error"));
      s.onload = () => {
        if (window.ymaps) window.ymaps.ready(() => resolve(window.ymaps!));
        else reject(new Error("ymaps missing"));
      };
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("yandex timeout")), 10_000);
    });
  }
  return loader;
}
