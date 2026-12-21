"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

import type { Job } from "@/lib/data/types";

import type { PinRating } from "../map/job-pin-card";
import type { LandingMapLabels } from "./landing-map-inner";

function MapPlaceholder() {
  return (
    <div
      aria-hidden
      className="border-border bg-muted aspect-[4/5] w-full rounded-2xl border motion-safe:animate-pulse sm:aspect-[16/10]"
    />
  );
}

// Leaflet touches `window`, so the map is client-only (no SSR). The skeleton
// fills the same aspect box so the layout doesn't jump when the chunk lands.
const Inner = dynamic(() => import("./landing-map-inner"), {
  ssr: false,
  loading: MapPlaceholder,
});

export function LandingMap(props: {
  jobs: Job[];
  labels: LandingMapLabels;
  ratings?: Record<string, PinRating>;
}) {
  // Dynamic import alone still downloads the map and tiles on hydration,
  // many screens below the search box. Start once as it approaches view.
  const [nearby, setNearby] = useState(false);
  const observe = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNearby(true);
      },
      { rootMargin: "480px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return nearby ? (
    <Inner {...props} />
  ) : (
    <div ref={observe}>
      <MapPlaceholder />
    </div>
  );
}
