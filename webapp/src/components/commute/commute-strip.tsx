"use client";

import { useId } from "react";
import { Bus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  commuteBand,
  formatCommuteKm,
  kmTo,
  yandexRouteUrl,
} from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

import { HomePointButton } from "./home-point-button";

const DOT = {
  near: "bg-green-500",
  medium: "bg-amber-500",
  far: "bg-muted-foreground",
} as const;

/**
 * The job page's "how do I get there": distance from home with its band, and
 * a Yandex Maps route by public transport (Yandex states the real time). No
 * home yet → the button to set one. No exact address → nothing.
 */
export function CommuteStrip({
  lat,
  lng,
}: {
  lat: number | null;
  lng: number | null;
}) {
  const t = useTranslations("commute");
  const locale = useLocale();
  const hintId = useId();
  const { point } = useHomePoint();
  if (lat == null || lng == null) return null;
  const km = kmTo(point, lat, lng);
  if (km == null || !point) return <HomePointButton />;
  const band = commuteBand(km);
  const bandLabel = t(
    band === "near" ? "bandNear" : band === "medium" ? "bandMedium" : "bandFar",
  );
  return (
    <div className="border-border bg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-2.5 sm:basis-60">
        <span className={cn("size-2.5 shrink-0 rounded-full", DOT[band])} />
        <div className="min-w-0">
          <p className="text-foreground font-bold">
            {t("fromHome", { distance: formatCommuteKm(km, locale) })}
          </p>
          <p className="text-muted-foreground text-xs">
            {bandLabel} · {t("straightLine")}
          </p>
        </div>
      </div>
      <p id={hintId} className="text-muted-foreground basis-full text-sm">
        {t("routeHint")}
      </p>
      {/* Construct the external URL only on activation. Nothing in the DOM
          can be prefetched by the browser or a navigation framework. */}
      <button
        type="button"
        aria-describedby={hintId}
        onClick={() =>
          window.open(
            yandexRouteUrl(point, { lat, lng }),
            "_blank",
            "noopener,noreferrer",
          )
        }
        className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"
      >
        <Bus className="size-4 shrink-0" aria-hidden />
        {t("routeCta")}
      </button>
    </div>
  );
}
