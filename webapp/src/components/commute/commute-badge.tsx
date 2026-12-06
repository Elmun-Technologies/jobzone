"use client";

import { Home } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { commuteBand, formatCommuteKm, kmTo } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

const BAND_CLS = {
  near: "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300",
  medium:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  far: "bg-muted text-muted-foreground",
} as const;

/**
 * "3,2 km" from the seeker's home, coloured by commute band. Renders nothing
 * before a home is set or for a job without an exact address — a city-centre
 * guess would be a made-up distance.
 */
export function CommuteBadge({
  lat,
  lng,
  className,
}: {
  lat: number | null;
  lng: number | null;
  className?: string;
}) {
  const t = useTranslations("commute");
  const locale = useLocale();
  const { point } = useHomePoint();
  const km = kmTo(point, lat, lng);
  if (km == null) return null;
  const text = formatCommuteKm(km, locale);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap",
        BAND_CLS[commuteBand(km)],
        className,
      )}
      title={t("fromHome", { distance: text })}
    >
      <Home className="size-3" aria-hidden />
      <span className="sr-only">{t("fromHome", { distance: text })}</span>
      <span aria-hidden>{text}</span>
    </span>
  );
}
