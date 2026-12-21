import { useEffect, useState } from "react";
import { loadMoreMapJobs } from "@/lib/actions/jobs";
import type { Job } from "@/lib/data/types";
import type { MapQuery } from "@/lib/map-query";

type Page = { jobs: Job[]; total: number; nextOffset: number | null };
type ResponseState = {
  first: Job[];
  key: string;
  page: Page | null;
  error: boolean;
  more: boolean;
};

/** The request key includes camera, pay and all server filters. Clearing
 * search restores the initial feed without putting stale pins on the map. */
export function useMapPages(
  first: Job[],
  initialTotal: number,
  initialOffset: number | null | undefined,
  daily: boolean,
  scope: MapQuery | null,
) {
  const key = JSON.stringify([daily, scope]);
  const [result, setResult] = useState<ResponseState | null>(null);
  const [attempt, retry] = useState(0);
  const current = result?.first === first && result.key === key ? result : null;
  const remote = scope !== null;
  const initial = {
    jobs: first,
    total: initialTotal,
    nextOffset:
      initialOffset === undefined
        ? first.length < initialTotal
          ? first.length
          : null
        : initialOffset,
  };
  const page = current?.page ?? initial;
  const pending = remote && !current;
  const status = current?.error
    ? "error"
    : pending || current?.more
      ? "loading"
      : "idle";
  useEffect(() => {
    if (!remote) return;
    let live = true;
    const timer = setTimeout(async () => {
      const [, request] = JSON.parse(key) as [boolean, MapQuery];
      const next = await loadMoreMapJobs(0, daily, request).catch(() => null);
      if (live)
        setResult({ first, key, page: next, error: !next, more: false });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, first, daily, remote, attempt]);

  async function load() {
    if (status === "loading") return;
    if (remote && !current?.page) {
      setResult(null);
      retry((n) => n + 1);
      return;
    }
    const offset = page.nextOffset;
    if (offset == null) return;
    const active = { first, key, page, error: false, more: true };
    setResult(active);
    const next = await (
      scope
        ? loadMoreMapJobs(offset, daily, scope)
        : loadMoreMapJobs(offset, daily)
    ).catch(() => null);
    setResult((old) => {
      if (old !== active) return old;
      if (!next) return { ...active, more: false, error: true };
      const ids = new Set(page.jobs.map((j) => j.id));
      const jobs = page.jobs.concat(next.jobs.filter((j) => !ids.has(j.id)));
      return {
        first,
        key,
        page: {
          jobs,
          total:
            next.nextOffset == null
              ? jobs.length
              : Math.max(jobs.length, next.total),
          nextOffset: next.nextOffset,
        },
        error: false,
        more: false,
      };
    });
  }
  return {
    jobs: remote && !current?.page ? [] : page.jobs,
    total: remote && !current?.page ? 0 : page.total,
    load,
    status,
    hasMore: remote && !current?.page ? true : page.nextOffset != null,
  };
}
