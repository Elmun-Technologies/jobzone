"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { useSession } from "@/components/auth/session-provider";
import { loadHomePoint, saveHomePoint } from "@/lib/actions/home-point";
import { coarse, encodePoint, parsePoint, type Point } from "@/lib/commute";

const KEY = "yolla.homePoint";
const EVENT = "yolla:home-point";
const GUEST = "guest";
let ownerChecked: string | null = null;
let revision = 0;
let fallback: string | null = null;

function snapshot(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return fallback;
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, onChange);
  };
}

function write(owner: string, p: Point | null) {
  revision++;
  const raw = p ? `${owner}|${encodePoint(p)}` : null;
  try {
    if (raw) window.localStorage.setItem(KEY, raw);
    else window.localStorage.removeItem(KEY);
    fallback = null;
  } catch {
    fallback = raw;
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The exact pin is scoped to the current account on this device. All
 * profile writes and search URLs use a coarse point, including guest flows. */
export function useHomePoint() {
  const { signedIn, userId } = useSession();
  const owner = signedIn === false ? GUEST : signedIn ? userId : null;
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const point = useMemo(
    () =>
      owner && raw?.startsWith(`${owner}|`)
        ? parsePoint(raw.slice(owner.length + 1))
        : null,
    [owner, raw],
  );

  useEffect(() => {
    if (!owner || ownerChecked === owner) return;
    ownerChecked = owner;
    revision++;
    // A legacy untagged pin cannot safely be assigned to this account.
    const saved = snapshot();
    if (saved?.startsWith(`${owner}|`)) return;
    if (saved) write(owner, null);
    if (owner === GUEST) return;
    const request = revision;
    void loadHomePoint(owner)
      .then((p) => {
        if (p && request === revision && !snapshot()) write(owner, coarse(p));
      })
      .catch(() => {});
  }, [owner]);

  const set = useCallback(
    async (p: Point) => {
      if (!owner || ownerChecked !== owner) return { ok: false };
      write(owner, p);
      return owner === GUEST ? { ok: true } : saveHomePoint(coarse(p), owner);
    },
    [owner],
  );

  const clear = useCallback(async () => {
    if (!owner || ownerChecked !== owner) return { ok: false };
    write(owner, null);
    return owner === GUEST ? { ok: true } : saveHomePoint(null, owner);
  }, [owner]);

  return { point, urlPoint: point ? coarse(point) : null, set, clear, owner };
}
