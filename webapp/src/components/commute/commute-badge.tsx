"use client";

import { Home } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { commuteBand, formatCommuteKm, kmTo } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

const DOT_CLS = {
  near: "bg-green-600",
  medium: "bg-amber-500",
  far: "bg-muted-foreground/50",
} as const;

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
  plain = false,
}: {
  lat: number | null;
  lng: number | null;
  className?: string;
  /** Inline text for a meta line: the house, the distance and a small band
   * dot, no coloured pill. */
  plain?: boolean;
}) {
  const t = useTranslations("commute");
  const locale = useLocale();
  const { point } = useHomePoint();
  const km = kmTo(point, lat, lng);
  if (km == null) return null;
  const text = formatCommuteKm(km, locale);
  if (plain) {
    return (
      <span
        className={cn(
          "text-foreground inline-flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap",
          className,
        )}
        title={t("fromHome", { distance: text })}
      >
        <Home className="size-3.5" aria-hidden />
        <span className="sr-only">{t("fromHome", { distance: text })}</span>
        <span aria-hidden>{text}</span>
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", DOT_CLS[commuteBand(km)])}
        />
      </span>
    );
  }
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
