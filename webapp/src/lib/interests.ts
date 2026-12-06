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
const SESSION_SEED = "yolla.feedSeed";

export function readInterests(): Record<string, InterestEntry> {
  try {
    const raw = window.localStorage.getItem(INTERESTS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, [number, number]>;
    const out: Record<string, InterestEntry> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1])) {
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
): void {
  if (!category) return;
  try {
    const now = Date.now();
    const all = readInterests();
    all[category] = bumpInterest(all[category], delta, now);
    window.localStorage.setItem(
      INTERESTS,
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

/**
 * This visit's number: one per browser session (a new tab after the last one
 * closed, or a fresh day's first open), so the feed holds still while the
 * seeker moves between pages and changes on the next visit.
 */
export function visitSeed(): number {
  try {
    const held = Number(window.sessionStorage.getItem(SESSION_SEED));
    if (Number.isInteger(held) && held > 0) return held;
    const next = (Number(window.localStorage.getItem(VISITS)) || 0) + 1;
    window.localStorage.setItem(VISITS, String(next));
    window.sessionStorage.setItem(SESSION_SEED, String(next));
    return next;
  } catch {
    return 1;
  }
}

type SeenHistory = [number, string[]][];

function readHistory(): SeenHistory {
  try {
    const raw = window.localStorage.getItem(SEEN);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? (parsed.filter(
          (h) =>
            Array.isArray(h) && typeof h[0] === "number" && Array.isArray(h[1]),
        ) as SeenHistory)
      : [];
  } catch {
    return [];
  }
}

/** Ids the last visits (not this one) showed at the head of the feed. */
export function readSeen(seed: number): Set<string> {
  const seen = new Set<string>();
  for (const [s, ids] of readHistory()) {
    if (s !== seed) for (const id of ids) seen.add(id);
  }
  return seen;
}

/** Remembers what visit [seed] showed first, keeping the last few visits. */
export function writeSeen(seed: number, headIds: string[]): void {
  try {
    const kept = readHistory().filter(([s]) => s !== seed);
    const next: SeenHistory = [
      ...kept.slice(Math.max(0, kept.length - FOR_YOU.seenVisits + 1)),
      [seed, headIds],
    ];
    window.localStorage.setItem(SEEN, JSON.stringify(next));
  } catch {
    // Not persisted: the next visit simply does not push these down.
  }
}
