"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { loadHomePoint, saveHomePoint } from "@/lib/actions/home-point";
import { coarse, encodePoint, parsePoint, type Point } from "@/lib/commute";

const KEY = "yolla.homePoint";
const EVENT = "yolla:home-point";
let profileChecked = false;

function read(): Point | null {
  try {
    return parsePoint(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

// Snapshot cache: useSyncExternalStore needs a stable value between changes.
let cachedRaw: string | null | undefined;
let cachedPoint: Point | null = null;
function snapshot(): Point | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedPoint = parsePoint(raw);
  }
  return cachedPoint;
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, onChange);
  };
}

function write(p: Point | null) {
  try {
    if (p) window.localStorage.setItem(KEY, encodePoint(p));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Private mode: the point lives for this page only.
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * The seeker's home point. The exact point lives in this browser; a signed-in
 * seeker also gets the coarse copy on their profile (so a new browser starts
 * from it). `urlPoint` is what may go into a shareable URL — never the exact
 * one.
 */
export function useHomePoint() {
  const point = useSyncExternalStore(subscribe, snapshot, () => null);

  // A fresh browser with no local point: adopt the profile's coarse one.
  useEffect(() => {
    if (point || profileChecked) return;
    profileChecked = true;
    loadHomePoint().then((p) => {
      if (p && !read()) write(p);
    });
  }, [point]);

  const set = useCallback(async (p: Point) => {
    write(p);
    return saveHomePoint(p);
  }, []);

  const clear = useCallback(async () => {
    write(null);
    return saveHomePoint(null);
  }, []);

  return {
    point,
    urlPoint: point ? coarse(point) : null,
    set,
    clear,
  };
}
