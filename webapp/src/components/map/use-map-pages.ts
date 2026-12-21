import { useState } from "react";
import { loadMoreMapJobs } from "@/lib/actions/jobs";
import type { Job } from "@/lib/data/types";

/** Map pages are independent of the filtered list's 50-card render limit. */
export function useMapPages(
  first: Job[],
  initialTotal: number,
  initialOffset?: number | null,
  daily = false,
) {
  const [page, setPage] = useState<{
    source: Job[];
    jobs: Job[];
    total: number;
    nextOffset: number | null;
  } | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  // A new server feed may belong to a different session or archive.
  const current = page?.source === first ? page : null;
  const jobs = current?.jobs ?? first;
  const total = current?.total ?? initialTotal;
  // A posting can move between the server's initial batches. The offset
  // counts rows consumed, including duplicates, rather than displayed pins.
  const firstOffset =
    initialOffset === undefined
      ? first.length < total
        ? first.length
        : null
      : initialOffset;
  const offset = current ? current.nextOffset : firstOffset;

  async function load() {
    if (offset == null || status === "loading") return;
    setStatus("loading");
    try {
      const next = await loadMoreMapJobs(offset, daily);
      if (!next) {
        setStatus("error");
        return;
      }
      const ids = new Set(jobs.map((j) => j.id));
      const merged = jobs.concat(next.jobs.filter((j) => !ids.has(j.id)));
      setPage({
        source: first,
        jobs: merged,
        total:
          next.nextOffset == null
            ? merged.length
            : Math.max(merged.length, next.total),
        nextOffset: next.nextOffset,
      });
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }
  return { jobs, total, load, status, hasMore: offset != null };
}
