"use client";

import { useState, useTransition } from "react";

import { resolveReport } from "@/lib/actions/admin/reports";

/**
 * Three-button row on each open report: mark reviewed / dismiss / action
 * taken. All three go through admin_resolve_report() → admin_audit(); the
 * table refreshes via `revalidatePath("/[locale]/admin/reports")` inside the
 * action, and any RPC error is surfaced inline instead of silently dropped.
 */
export function ReportActions({ reportId }: { reportId: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const s = {
    review: "Koʻrildi",
    dismiss: "Rad etish",
    actionTaken: "Chora koʻrildi",
  };

  function handle(status: "reviewed" | "dismissed" | "action_taken") {
    setError(null);
    start(async () => {
      const res = await resolveReport(reportId, status);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("reviewed")}
          className="rounded-md border border-border px-2 py-1 text-xs disabled:opacity-40"
        >
          {s.review}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("dismissed")}
          className="rounded-md border border-border px-2 py-1 text-xs disabled:opacity-40"
        >
          {s.dismiss}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("action_taken")}
          className="rounded-md bg-destructive text-destructive-foreground px-2 py-1 text-xs font-semibold disabled:opacity-40"
        >
          {s.actionTaken}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : null}
    </div>
  );
}
