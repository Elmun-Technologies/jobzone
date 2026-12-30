"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

function MapPlaceholder() {
  return (
    <div
      aria-hidden
      className="border-border bg-muted aspect-[4/5] max-h-[70svh] w-full rounded-2xl border motion-safe:animate-pulse sm:aspect-[16/9]"
    />
  );
}

// Leaflet touches `window`, so the map is client-only (no SSR). The skeleton
// fills the same aspect box so the layout doesn't jump when the chunk lands.
const Inner = dynamic(() => import("./landing-map-inner"), {
  ssr: false,
  loading: MapPlaceholder,
});

export function LandingMap() {
  // Dynamic import alone still downloads the map and tiles on hydration.
  // Start once as it approaches view, so the search box paints first.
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
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return nearby ? (
    <Inner />
  ) : (
    <div ref={observe}>
      <MapPlaceholder />
    </div>
  );
}
