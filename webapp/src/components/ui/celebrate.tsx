"use client";
import { useSession } from "@/components/auth/session-provider";

import { useEffect } from "react";

import { track } from "@/lib/analytics/track";
import { FOR_YOU } from "@/lib/for-you";
import { recordInterest } from "@/lib/interests";
import { playSuccess, primeFeedback } from "@/lib/sound";

type Submission =
  | { kind: "application"; jobId: string; category?: string | null }
  | { kind: "publication" };
let pending: (Submission & { id: string; started: number }) | null = null;

/**
 * Arm one confirmation in this tab. A validation failure, a duplicate, a
 * draft or a payment detour never returns this reference on a success page.
 */
export function prepareConfirmation(form: FormData, submission: Submission) {
  primeFeedback();
  if (!globalThis.crypto?.getRandomValues) return;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  pending = { ...submission, id, started: Date.now() };
  form.set("confirmationId", id);
}

/** Consume once, even across Strict Mode effects, reloads and back/forward. */
export function Celebrate({
  kind,
  id,
}: {
  kind: Submission["kind"];
  id?: string;
}) {
  const { userId } = useSession();
  useEffect(() => {
    if (!pending || pending.kind !== kind || pending.id !== id) return;
    const submission = pending;
    pending = null;
    if (Date.now() - submission.started > 120_000) return;
    playSuccess();
    if (submission.kind === "application") {
      recordInterest(submission.category, FOR_YOU.apply, userId);
      track("job_apply_submit", { job_id: submission.jobId, path: "form" });
    } else {
      track("vacancy_post_complete");
    }
  }, [kind, id, userId]);

  return null;
}
