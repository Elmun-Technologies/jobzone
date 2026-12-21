"use client";

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { track } from "@/lib/analytics/track";
import { hasAuthCookie } from "@/lib/auth/browser-session";
import {
  drawJobs,
  eligibleJobs,
  inDrawOrder,
  PREVIEW,
  DRAW_SIZE,
  RETURN_AFTER,
  type Draw,
} from "@/lib/discovery";
import type { Job } from "@/lib/data/types";
import { useHomePoint } from "@/lib/home-point";
import {
  nextSeed,
  readInterests,
  recentDraws,
  writeSeen,
} from "@/lib/interests";
import { useNow } from "@/lib/use-now";

type Surface = "hero" | "grid";
type DiscoveryState = {
  hero: Job[];
  grid: Job[];
  seed: number | null;
  refresh: (surface: Surface) => void;
  canRefresh: boolean;
};
const Context = createContext<DiscoveryState | null>(null);

export function useDiscovery() {
  const value = useContext(Context);
  if (!value) throw new Error("DiscoveryProvider is required");
  return value;
}

// In-memory only. A client navigation to a detail and back keeps its order.
// A new page load starts a new visit. Neither the private filters nor the
// point are ever written to the shared HTML cache.
let current: Draw | null = null;

async function exclusions(ids: string[]) {
  const out = new Set<string>();
  if (!hasAuthCookie() || !ids.length) return out;
  try {
    const { createClient } = await import("@/lib/supabase/client");
    const db = createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) return out;
    const [archived, applied] = await Promise.all([
      db
        .from("dismissed_jobs")
        .select("job_id")
        .eq("profile_id", user.id)
        .in("job_id", ids),
      db
        .from("applications")
        .select("job_id")
        .eq("applicant_id", user.id)
        .in("job_id", ids),
    ]);
    for (const row of [...(archived.data ?? []), ...(applied.data ?? [])])
      out.add(row.job_id);
  } catch {
    // The public list remains usable offline or during an auth outage.
  }
  return out;
}

export function DiscoveryProvider({
  jobs,
  children,
}: {
  jobs: Job[];
  children: ReactNode;
}) {
  const { point } = useHomePoint();
  const now = useNow();
  const [excluded, setExcluded] = useState(new Set<string>());
  const [draw, setDraw] = useState<Draw | null>(null);
  const pool = useMemo(
    () => eligibleJobs(jobs, excluded, now ?? 0),
    [jobs, excluded, now],
  );
  const ordered = useMemo(() => inDrawOrder(pool, draw), [pool, draw]);
  const visible = ordered.slice(0, DRAW_SIZE);
  const hero = visible.slice(0, PREVIEW);
  const grid = visible.length > PREVIEW ? visible.slice(PREVIEW) : visible;

  function drawNew(candidates: Job[], previous?: string[], surface?: Surface) {
    const recent = recentDraws();
    current = drawJobs(
      candidates,
      point,
      {
        seed: nextSeed(),
        nowMs: Date.now(),
        interests: readInterests(),
        seen: recent.seen,
        previous: previous ? new Set(previous) : recent.previous,
      },
      surface,
    );
    setDraw(current);
  }
  const openVisit = useEffectEvent((removed: Set<string>, force: boolean) => {
    const candidates = eligibleJobs(jobs, removed, Date.now());
    setExcluded(removed);
    if (!candidates.length) return;
    if (
      force ||
      !current ||
      Date.now() - current.at >= RETURN_AFTER ||
      !candidates.some((j) => current?.order.includes(j.id))
    ) {
      drawNew(candidates);
    } else {
      setDraw(current);
    }
  });

  useEffect(() => {
    let sequence = 0;
    let hiddenAt: number | undefined;
    const overrides = new Map<string, boolean>();
    async function load(force: boolean) {
      const version = ++sequence;
      const removed = await exclusions(jobs.map((j) => j.id));
      if (version !== sequence) return;
      for (const [id, hide] of overrides) {
        if (hide) removed.add(id);
        else removed.delete(id);
      }
      openVisit(removed, force);
    }
    const onDismiss = (e: Event) => {
      const { jobId, dismissed } = (e as CustomEvent).detail ?? {};
      if (typeof dismissed !== "boolean" || typeof jobId !== "string") return;
      overrides.set(jobId, dismissed);
      setExcluded((old) => {
        const next = new Set(old);
        if (dismissed) next.add(jobId);
        else next.delete(jobId);
        return next;
      });
    };
    function onVisibility() {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt !== undefined) {
        if (Date.now() - hiddenAt >= RETURN_AFTER) void load(true);
        hiddenAt = undefined;
      }
    }
    void load(false);
    window.addEventListener("yolla:dismiss", onDismiss);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      sequence++;
      window.removeEventListener("yolla:dismiss", onDismiss);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [jobs]);

  const ids = visible.map((j) => j.id).join(",");
  useEffect(() => {
    if (draw && ids) writeSeen(draw.seed, ids.split(","));
  }, [draw, ids]);

  function refresh(surface: Surface) {
    const old = visible.map((j) => j.id);
    // A short list can still show different hero cards by swapping sections.
    const previous =
      ordered.length > DRAW_SIZE
        ? old
        : (surface === "hero" ? hero : grid).map((j) => j.id);
    drawNew(pool, previous, surface);
    track("discovery_refresh", { surface });
  }
  return (
    <Context.Provider
      value={{
        hero,
        grid,
        seed: draw?.seed ?? null,
        refresh,
        canRefresh: ordered.length > PREVIEW,
      }}
    >
      {children}
    </Context.Provider>
  );
}
