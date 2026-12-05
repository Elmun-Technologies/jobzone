"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { hasAuthCookie } from "@/lib/auth/browser-session";

interface SavedJobsValue {
  saved: Set<string> | null;
  setJobSaved: (jobId: string, isSaved: boolean) => void;
}

const noop = () => {};

/** `saved: null` until we know — a signed-out visitor settles on an empty set. */
const SavedJobsContext = createContext<SavedJobsValue>({
  saved: null,
  setJobSaved: noop,
});

/**
 * The seeker's saved vacancies, fetched in the browser instead of on the
 * server so public pages stay CDN-cacheable.
 */
export function SavedJobsProvider({ children }: { children: React.ReactNode }) {
  const [saved, setSaved] = useState<Set<string> | null>(null);

  const setJobSaved = useCallback((jobId: string, isSaved: boolean) => {
    setSaved((prev) => {
      const next = new Set(prev ?? []);
      if (isSaved) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!hasAuthCookie()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSaved(new Set());
      return;
    }
    (async () => {
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          if (!cancelled) setSaved(new Set());
          return;
        }
        const { data } = await supabase.from("my_bookmarked_jobs").select("id");
        if (cancelled) return;
        setSaved(
          new Set((data ?? []).map((r) => String((r as { id: unknown }).id))),
        );
      } catch {
        if (!cancelled) setSaved(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(() => ({ saved, setJobSaved }), [saved, setJobSaved]);

  return (
    <SavedJobsContext.Provider value={value}>
      {children}
    </SavedJobsContext.Provider>
  );
}

/**
 * Whether this job is saved, or `null` while unknown. A caller with its own
 * server-rendered answer (the saved list, the account pages) keeps using that.
 */
export function useSavedJob(jobId: string): boolean | null {
  const { saved } = useContext(SavedJobsContext);
  return saved === null ? null : saved.has(jobId);
}

export function useSetSavedJob(): (jobId: string, isSaved: boolean) => void {
  return useContext(SavedJobsContext).setJobSaved;
}
