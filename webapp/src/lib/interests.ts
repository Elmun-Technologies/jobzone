"use client";

import { FOR_YOU, bumpInterest, type InterestEntry } from "@/lib/for-you";

/**
 * The browser side of "Siz uchun": what this seeker opens, saves, applies to
 * and archives, per category, plus the visit counter that reshuffles the feed
 * and the ids the last visits showed first. All of it stays in this browser —
 * the web twin of `lib/features/feed/application/for_you_providers.dart`.
 */

const INTERESTS = "yolla.interests";
const VISITS = "yolla.feedVisits";
const SEEN = "yolla.feedSeen";

// Never attribute the old shared history to whichever account signs in next.
// Keep a separate guest history and scope each authenticated tab to its user.
function storeFor(owner: string | null) {
  return owner ? window.sessionStorage : window.localStorage;
}
function key(name: string, owner: string | null) {
  return name + ".v2." + (owner || "guest");
}

export function readInterests(
  owner: string | null = null,
): Record<string, InterestEntry> {
  try {
    const raw = storeFor(owner).getItem(key(INTERESTS, owner));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, [number, number]>;
    const out: Record<string, InterestEntry> = Object.create(null);
    for (const [k, v] of Object.entries(parsed)) {
      if (
        Array.isArray(v) &&
        Number.isFinite(v[0]) &&
        Number.isFinite(v[1]) &&
        v[1] <= Date.now() &&
        Date.now() - v[1] < 90 * 86400000
      ) {
        out[k] = { weight: v[0], atMs: v[1] };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Adds one event (`FOR_YOU.view` / `save` / `apply` / `dismiss`). */
export function recordInterest(
  category: string | null | undefined,
  delta: number,
  owner: string | null = null,
): void {
  if (!category || !Number.isFinite(delta) || category === "__proto__") return;
  try {
    const now = Date.now();
    const all = readInterests(owner);
    all[category] = bumpInterest(all[category], delta, now);
    storeFor(owner).setItem(
      key(INTERESTS, owner),
      JSON.stringify(
        Object.fromEntries(
          Object.entries(all).map(([k, e]) => [k, [e.weight, e.atMs]]),
        ),
      ),
    );
  } catch {
    // Private mode / storage full: the feed simply stays unpersonalised.
  }
}

// React can ask for a snapshot more than once. Only an explicit new draw
// increments the sequence, never reading a snapshot or opening a detail.
let memorySeed = 0;
export function nextSeed(): number {
  memorySeed++;
  try {
    const stored = Number(window.localStorage.getItem(VISITS));
    if (Number.isSafeInteger(stored) && stored < Number.MAX_SAFE_INTEGER - 1)
      memorySeed = Math.max(memorySeed, stored + 1);
    window.localStorage.setItem(VISITS, String(memorySeed));
  } catch {
    // Storage can be disabled even when just accessing the property.
  }
  return memorySeed;
}

type SeenHistory = [number, string[]][];

function readHistory(owner: string | null): SeenHistory {
  try {
    const raw = storeFor(owner).getItem(key(SEEN, owner));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? (parsed
          .filter(
            (h) =>
              Array.isArray(h) &&
              Number.isSafeInteger(h[0]) &&
              Array.isArray(h[1]) &&
              h[1].every((id: unknown) => typeof id === "string"),
          )
          .slice(-FOR_YOU.seenVisits) as SeenHistory)
      : [];
  } catch {
    return [];
  }
}

export function recentDraws(owner: string | null = null) {
  const history = readHistory(owner);
  return {
    previous: new Set(history.at(-1)?.[1] ?? []),
    seen: new Set(history.flatMap(([, ids]) => ids)),
  };
}

/** Remembers what visit [seed] showed first, keeping the last few visits. */
export function writeSeen(
  seed: number,
  headIds: string[],
  owner: string | null = null,
): void {
  try {
    const kept = readHistory(owner).filter(([s]) => s !== seed);
    const next: SeenHistory = [
      ...kept.slice(Math.max(0, kept.length - FOR_YOU.seenVisits + 1)),
      [seed, headIds],
    ];
    storeFor(owner).setItem(key(SEEN, owner), JSON.stringify(next));
  } catch {
    // Not persisted: the next visit simply does not push these down.
  }
}
