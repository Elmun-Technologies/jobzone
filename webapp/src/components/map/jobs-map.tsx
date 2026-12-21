"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef } from "react";

import type { Job } from "@/lib/data/types";
import { cn } from "@/lib/utils";

import type { MapRatings } from "./jobs-map-inner";

// Leaflet touches `window`, so the map is client-only (no SSR). The skeleton
// fills the sized container below, so it is pixel-identical to the mounted
// map — no jump when the dynamic import resolves.
const Inner = dynamic(() => import("./jobs-map-inner"), {
  ssr: false,
  loading: () => <div className="bg-muted h-full w-full animate-pulse" />,
});

/**
 * Branded "jobs near you" map: volt/ink job-title markers, a you-are-here
 * pin with near-me/salary/schedule filter chips, and a 2-click apply CTA in
 * each pin's card. Shared by the /explore page and the landing map showcase.
 */
export function JobsMap({
  jobs,
  total,
  ratings,
  height,
  fullBleed = false,
  daily = false,
  nextOffset,
}: {
  jobs: Job[];
  /** Open vacancies in all (the map may hold fewer, see MAP_JOB_CAP). */
  total?: number;
  ratings?: MapRatings;
  height?: string;
  fullBleed?: boolean;
  daily?: boolean;
  nextOffset?: number | null;
}) {
  // Full-bleed = viewport minus the 64px header, and on phones minus the 56px
  // tab bar too (the body reserves that space, so without subtracting it here
  // the "full screen" map is one tab-bar taller than the screen and the page
  // scrolls). `--tabbar` is 0 from `md` up, where the bar is hidden.
  const mapHeight = fullBleed
    ? "calc(100dvh - 4rem - var(--tabbar))"
    : (height ?? "70vh");
  // The 4rem above is only the first paint's guess: the header is taller
  // than that, and the site banner (when on) sits above it. Measured from
  // where the map really starts, the full-bleed map ends exactly at the tab
  // bar, so its bottom card strip is never drawn under it.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!fullBleed || !el) return;
    const fit = () => {
      const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY);
      el.style.height = `calc(100dvh - ${Math.round(top)}px - var(--tabbar))`;
    };
    fit();
    // The banner can be closed and the header can wrap: re-fit on any change.
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [fullBleed]);
  return (
    <div
      ref={ref}
      className={cn(
        "relative overflow-hidden",
        !fullBleed && "border-border rounded-2xl border",
      )}
      style={{ height: mapHeight }}
    >
      <Inner
        jobs={jobs}
        total={total ?? jobs.length}
        ratings={ratings}
        fullBleed={fullBleed}
        daily={daily}
        nextOffset={nextOffset}
      />
    </div>
  );
}
