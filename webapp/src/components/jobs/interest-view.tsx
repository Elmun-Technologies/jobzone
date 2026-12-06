"use client";

import { useEffect } from "react";

import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";

/** Once per vacancy per browser session: one already-counted open is enough. */
const counted = new Set<string>();

/**
 * Counts an opened vacancy toward its trade in "Siz uchun" — the lightest of
 * the signals (a save, an application weigh more). Stays in this browser.
 */
export function InterestView({
  jobId,
  category,
}: {
  jobId: string;
  category: string | null;
}) {
  useEffect(() => {
    if (!category || counted.has(jobId)) return;
    counted.add(jobId);
    recordInterest(category, FOR_YOU.view);
  }, [jobId, category]);
  return null;
}
