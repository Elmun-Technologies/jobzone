"use client";

import { REGULAR_PAY_FILTER } from "@/lib/job-pay";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useSession } from "@/components/auth/session-provider";
import { track } from "@/lib/analytics/track";
import { JOB_CARD_COLUMNS } from "@/lib/data/job-card-columns";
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
import { feedSlices, readSlices } from "@/lib/discovery-pool";
import { useHomePoint } from "@/lib/home-point";
import {
  nextSeed,
  readInterests,
  recentDraws,
  writeSeen,
} from "@/lib/interests";
import { toJob } from "@/lib/data/mappers";
import type { LocalArea } from "@/lib/local-area";
import { localJobArgs } from "@/lib/local-job-feed";
import { useLocalArea } from "@/lib/use-local-area";
import { useNow } from "@/lib/use-now";

type Surface = "hero" | "grid";
type DiscoveryState = {
  hero: Job[];
  grid: Job[];
  titles: string[];
  seed: number | null;
  scene: number;
  refresh: (surface: Surface) => void;
  canRefresh: boolean;
  loadingArea: boolean;
};
const Context = createContext<DiscoveryState | null>(null);

export function useDiscovery() {
  const value = useContext(Context);
  if (!value) throw new Error("DiscoveryProvider is required");
  return value;
}

/** Search uses the same eligible pool as the recommendations, with the
 * static titles still available before hydration and outside the provider. */
export function useDiscoveryTitles(fallback: string[]) {
  return useContext(Context)?.titles ?? fallback;
}

// In-memory only. A client navigation to a detail and back keeps its order.
// A new page load starts a new visit. Neither the private filters nor the
// point are ever written to the shared HTML cache.
let current: (Draw & { scope: string }) | null = null;
// The wider choice of this visit. Kept with the draw: reading another random
// sample on the way back from a vacancy would reshuffle the page.
let sampled: { scope: string; at: number; rows: Job[] } | null = null;

// Never trim the nationwide HTML pool to guess nearby jobs. Ask Postgres
// to rank all open vacancies first. No browser ordering or shared cache.
async function regionalPool(area: LocalArea, signal: AbortSignal) {
  try {
    const { createClient } = await import("@/lib/supabase/client");
    const { data, error } = await createClient()
      .rpc("local_job_feed", localJobArgs(area))
      .select(JOB_CARD_COLUMNS)
      .eq("status", "open")
      .or(REGULAR_PAY_FILTER)
      .limit(48)
      .abortSignal(signal);
    if (!error && Array.isArray(data)) return data.map(toJob);
  } catch {
    // The national HTML pool still works during a backend outage.
  }
  return null;
}

/** Ids travel in the request line, which proxies cap at about 8 KB. */
const ID_CHUNK = 60;

async function exclusions(ids: string[], userId: string | null) {
  const out = new Set<string>();
  if (!userId || !ids.length) return out;
  try {
    const { createClient } = await import("@/lib/supabase/client");
    const db = createClient();
    const unique = [...new Set(ids)];
    const chunks = Array.from(
      { length: Math.ceil(unique.length / ID_CHUNK) },
      (_, i) => unique.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK),
    );
    const found = await Promise.all(
      chunks.flatMap((part) => [
        db
          .from("dismissed_jobs")
          .select("job_id")
          .eq("profile_id", userId)
          .in("job_id", part),
        db
          .from("applications")
          .select("job_id")
          .eq("applicant_id", userId)
          .in("job_id", part),
      ]),
    );
    for (const { data } of found)
      for (const row of data ?? []) out.add(row.job_id);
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
  const { userId, signedIn } = useSession();
  const resolving = signedIn === null || Boolean(signedIn && !userId);
  const [scene, setScene] = useState(0);
  const { area } = useLocalArea();
  const { region, district = null, lat = null, lng = null } = area ?? {};
  const local = useMemo(
    () => (region ? { region, district, lat, lng } : null),
    [region, district, lat, lng],
  );
  const scope = JSON.stringify([userId, local]);
  const [loaded, setLoaded] = useState<{ scope: string; rows: Job[] } | null>(
    null,
  );
  // Never display another area’s private result while a selection loads.
  const ready = loaded?.scope === scope;
  const rows = ready ? loaded.rows : jobs;
  const now = useNow();
  const [excluded, setExcluded] = useState(new Set<string>());
  const [lastDraw, setDraw] = useState<Draw | null>(null);
  const draw = ready ? lastDraw : null;
  const pool = useMemo(
    () => eligibleJobs(rows, excluded, now ?? 0),
    [rows, excluded, now],
  );
  const ordered = useMemo(() => inDrawOrder(pool, draw), [pool, draw]);
  const visible = ordered.slice(0, DRAW_SIZE);
  const hero = visible.slice(0, PREVIEW);
  const grid = visible.length > PREVIEW ? visible.slice(PREVIEW) : visible;

  function drawNew(candidates: Job[], previous?: string[], surface?: Surface) {
    const recent = recentDraws(userId);
    current = {
      scope,
      ...drawJobs(
        candidates,
        point,
        {
          area: local,
          seed: nextSeed(),
          nowMs: Date.now(),
          interests: readInterests(userId),
          seen: recent.seen,
          previous: previous ? new Set(previous) : recent.previous,
        },
        surface,
      ),
    };
    setDraw(current);
  }
  const readSample = useEffectEvent(async (force: boolean) => {
    const nowMs = Date.now();
    if (!force && sampled?.scope === scope && nowMs - sampled.at < RETURN_AFTER)
      return sampled.rows;
    const rows = await readSlices(
      feedSlices({
        area: local,
        home: point,
        interests: readInterests(userId),
        nowMs,
      }),
      nowMs,
    ).catch(() => []);
    if (rows.length) sampled = { scope, at: nowMs, rows };
    return rows;
  });
  const openVisit = useEffectEvent(
    (
      incomingScope: string,
      incoming: Job[],
      removed: Set<string>,
      force: boolean,
    ) => {
      if (incomingScope !== scope) return;
      const candidates = eligibleJobs(incoming, removed, Date.now());
      // Publish the new pool atomically with its exclusions and ranking.
      setLoaded({ scope, rows: incoming });
      setExcluded(removed);
      if (!candidates.length) {
        setDraw(null);
        return;
      }
      if (
        force ||
        !current ||
        current.scope !== scope ||
        Date.now() - current.at >= RETURN_AFTER ||
        candidates.some((j) => !current?.order.includes(j.id))
      ) {
        drawNew(candidates);
      } else {
        setDraw(current);
      }
    },
  );

  useEffect(() => {
    if (resolving) return;
    let sequence = 0;
    let controller: AbortController | undefined;
    let hiddenAt: number | undefined;
    const overrides = new Map<string, boolean>();
    async function load(force: boolean) {
      const version = ++sequence;
      controller?.abort();
      controller = new AbortController();
      const [base, sample] = await Promise.all([
        local ? regionalPool(local, controller.signal) : null,
        readSample(force),
      ]);
      const incoming = [...(base ?? jobs), ...sample];
      if (version !== sequence) return;
      const removed = await exclusions(
        incoming.map((j) => j.id),
        userId,
      );
      if (version !== sequence) return;
      for (const [id, hide] of overrides) {
        if (hide) removed.add(id);
        else removed.delete(id);
      }
      openVisit(scope, incoming, removed, force);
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
      controller?.abort();
      window.removeEventListener("yolla:dismiss", onDismiss);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [jobs, local, scope, userId, resolving]);

  const ids = visible.map((j) => j.id).join(",");
  useEffect(() => {
    if (draw && ids) writeSeen(draw.seed, ids.split(","), userId);
  }, [draw, ids, userId]);

  function refresh(surface: Surface) {
    const old = visible.map((j) => j.id);
    // A short list can still show different hero cards by swapping sections.
    const previous =
      ordered.length > DRAW_SIZE
        ? old
        : (surface === "hero" ? hero : grid).map((j) => j.id);
    drawNew(pool, previous, surface);
    setScene((value) => value + 1);
    track("discovery_refresh", { surface });
  }
  return (
    <Context.Provider
      value={{
        hero,
        grid,
        titles: pool.map((j) => j.title),
        seed: draw?.seed ?? null,
        scene,
        refresh,
        loadingArea: !!local && !ready,
        canRefresh: (!local || ready) && ordered.length > PREVIEW,
      }}
    >
      {children}
    </Context.Provider>
  );
}
