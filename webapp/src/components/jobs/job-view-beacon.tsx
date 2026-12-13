"use client";

import { useEffect } from "react";

import { logJobView } from "@/lib/actions/plan-highlight";

/**
 * Counts one open of a job page for the employer's analytics (0118), once
 * per job per browser tab session. Renders nothing.
 */
export function JobViewBeacon({ jobId }: { jobId: string }) {
  useEffect(() => {
    const key = `yolla:viewed:${jobId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode: count anyway.
    }
    void logJobView(jobId);
  }, [jobId]);
  return null;
}
