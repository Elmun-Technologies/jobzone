"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useSession } from "@/components/auth/session-provider";

interface SavedJobs {
  userId: string | null;
  loaded: Set<string> | null;
  // Confirmed writes always take precedence over a slow initial read.
  changes: Map<string, boolean>;
}

const SavedJobsContext = createContext<{
  jobs: SavedJobs;
  setJobSaved: (jobId: string, isSaved: boolean) => void;
} | null>(null);

/** Keep public pages cacheable and reuse the existing session lookup. */
export function SavedJobsProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useSession();
  const [jobs, setJobs] = useState<SavedJobs>({
    userId,
    loaded: null,
    changes: new Map(),
  });
  if (jobs.userId !== userId) {
    // Keep writes made before initial auth hydration, never across accounts.
    setJobs({
      userId,
      loaded: null,
      changes: jobs.userId === null ? jobs.changes : new Map(),
    });
  }

  const setJobSaved = useCallback(
    (jobId: string, isSaved: boolean) => {
      setJobs((prev) => {
        if (userId && prev.userId !== userId) return prev;
        const changes = new Map(prev.changes).set(jobId, isSaved);
        return { ...prev, changes };
      });
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const { data, error } = await createClient()
          .from("my_bookmarked_jobs")
          .select("id");
        if (cancelled || error || !data) return;
        const loaded = new Set(
          data.map((r) => String((r as { id: unknown }).id)),
        );
        setJobs((prev) =>
          prev.userId === userId ? { ...prev, loaded } : prev,
        );
      } catch {
        // Keep server-rendered defaults and any confirmed client writes.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const value = useMemo(() => ({ jobs, setJobSaved }), [jobs, setJobSaved]);
  return (
    <SavedJobsContext.Provider value={value}>
      {children}
    </SavedJobsContext.Provider>
  );
}

/** A server-rendered saved list can report a save before client hydration. */
export function useSavedJob(jobId: string, initial: boolean) {
  const context = useContext(SavedJobsContext);
  const [local, setLocal] = useState(initial);
  if (!context) return [local, setLocal] as const;
  const { jobs, setJobSaved } = context;
  const saved =
    jobs.changes.get(jobId) ?? (initial || !!jobs.loaded?.has(jobId));
  return [saved, (next: boolean) => setJobSaved(jobId, next)] as const;
}
