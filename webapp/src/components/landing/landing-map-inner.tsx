"use client";

import { Minus, Navigation, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useSiteConfig } from "@/components/site-config/site-config-provider";
import { Link, useRouter } from "@/i18n/navigation";
import { loadHomeMapJobs } from "@/lib/actions/jobs";
import type { Job } from "@/lib/data/types";
import { groupNumber } from "@/lib/format";
import { useHomePoint } from "@/lib/home-point";
import { useDocumentDark } from "@/lib/use-document-dark";
import { useLocalArea } from "@/lib/use-local-area";
import { jobLatLng } from "@/lib/uz-geo";

import { PinCardOverlay, usePinHover } from "../map/job-pin-card";
import { LeafletMap } from "../map/leaflet-map";
import type { MapApi } from "../map/map-api";
import { YandexMap } from "../map/yandex-map";
import { homeMapView } from "./landing-map-shared";

type Pinned = Job & { lat: number; lng: number };
type Loaded = { key: string; pins: Pinned[]; total: number; far: boolean };

/** Fewer pins than this and the map looks further out. */
const ENOUGH = 5;

/** The vacancies around the seeker, on the same engines and pins as
 * /explore. */
export default function LandingMapInner() {
  const t = useTranslations("explore.map");
  const tc = useTranslations("commute");
  const locale = useLocale();
  const router = useRouter();
  const dark = useDocumentDark();
  const { point: home } = useHomePoint();
  const { area } = useLocalArea();
  const view = useMemo(() => homeMapView(home, area), [home, area]);

  const { yandexMapsKey } = useSiteConfig();
  const [yandexFailed, setYandexFailed] = useState(false);
  const useYandex = !!yandexMapsKey && !yandexFailed;

  const [map, setMap] = useState<MapApi | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = JSON.stringify(view.bounds);
  useEffect(() => {
    let live = true;
    void (async () => {
      const read = (bounds: typeof view.bounds) =>
        loadHomeMapJobs(bounds).catch(() => null);
      let page = await read(view.bounds);
      const far = !page || page.jobs.length < ENOUGH;
      if (far) page = (await read(view.wider)) ?? page;
      if (!live || !page) return;
      setLoaded({
        key: JSON.stringify(view.bounds),
        total: page.total,
        far,
        pins: page.jobs.flatMap((job) => {
          const at = jobLatLng(job);
          return at ? [{ ...job, ...at }] : [];
        }),
      });
    })();
    return () => {
      live = false;
    };
  }, [view]);
  const current = loaded?.key === key ? loaded : null;
  const zoom = current?.far ? 9 : view.camera.zoom;
  useEffect(() => {
    if (current) map?.panTo(view.camera.to, zoom);
  }, [map, current, view, zoom]);
  const pins = loaded?.pins ?? NONE;

  const goToJob = useCallback(
    (id: string) => router.push(`/jobs/${id}`),
    [router],
  );
  const { wrapRef, hover, api, handlers } = usePinHover(goToJob, 56);
  const hovered = hover ? pins.find((x) => x.id === hover.jobId) : null;

  return (
    <div
      ref={wrapRef}
      {...handlers}
      // `isolate` keeps Leaflet's pane z-indexes (up to 700) and our overlays
      // under page-level ones such as the drawer.
      className="border-border relative isolate aspect-[4/5] max-h-[70svh] w-full overflow-hidden rounded-2xl border sm:aspect-[16/9]"
    >
      {useYandex ? (
        <YandexMap
          jobs={pins}
          loc={view.you}
          home={home}
          homeLabel={tc("chipSet")}
          initial={view.camera}
          locale={locale}
          youAreHere={t("youAreHere")}
          onPinClick={goToJob}
          hoverApi={api}
          onApi={setMap}
          wheelZoom={false}
          touchDrag={false}
          onError={() => {
            setMap(null);
            setYandexFailed(true);
          }}
        />
      ) : (
        <LeafletMap
          jobs={pins}
          loc={view.you}
          home={home}
          initial={view.camera}
          activeId={null}
          mapDark={dark}
          wheelZoom={false}
          touchDrag={false}
          onApi={setMap}
        />
      )}

      {hover && hovered ? <PinCardOverlay hover={hover} job={hovered} /> : null}

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[600] flex flex-wrap items-start gap-2 sm:inset-x-4 sm:top-4">
        <ChipLink href="/explore?minSalary=4000000">{t("salaryFrom")}</ChipLink>
        <ChipLink href="/explore?schedule=2_2">{t("schedule22")}</ChipLink>
        {current && current.total > 0 ? (
          <span className="ml-auto rounded-full bg-neutral-950 px-3 py-1.5 text-sm font-semibold text-white tabular-nums shadow-md">
            {t("total", {
              count: groupNumber(current.total),
              num: current.total,
            })}
          </span>
        ) : null}
      </div>

      {map ? (
        <div className="absolute top-1/2 right-3 z-[600] flex -translate-y-1/2 flex-col gap-1.5 sm:right-4">
          <ZoomButton label={t("zoomIn")} onClick={() => map.zoomBy(1)}>
            <Plus className="size-4" aria-hidden />
          </ZoomButton>
          <ZoomButton label={t("zoomOut")} onClick={() => map.zoomBy(-1)}>
            <Minus className="size-4" aria-hidden />
          </ZoomButton>
        </div>
      ) : null}

      <Link
        href="/explore#near"
        className="bg-primary text-primary-foreground hover:bg-primary/90 absolute right-3 bottom-6 z-[600] inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold shadow-lg transition-colors sm:right-4"
      >
        <Navigation className="size-4" aria-hidden />
        {t("nearMe")}
      </Link>
    </div>
  );
}

const NONE: Pinned[] = [];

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

function ZoomButton({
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
      className="dark:bg-card dark:text-foreground dark:hover:bg-muted flex size-10 items-center justify-center rounded-xl bg-white text-neutral-800 shadow-md ring-1 ring-black/5 transition-colors hover:bg-neutral-50 dark:ring-white/10"
    >
      {children}
    </button>
  );
}
