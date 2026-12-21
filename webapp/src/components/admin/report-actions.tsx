"use client";

import { useState, useTransition } from "react";

import { approveJobRevision, resolveReport } from "@/lib/actions/admin/reports";

/**
 * Three-button row on each open report: mark reviewed / dismiss / action
 * taken. All three go through admin_resolve_report() → admin_audit(); the
 * table refreshes via `revalidatePath("/[locale]/admin/reports")` inside the
 * action, and any RPC error is surfaced inline instead of silently dropped.
 */
export function ReportActions({
  reportId,
  revision,
}: {
  reportId: number;
  revision?: string;
}) {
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

  if (revision)
    return (
      <details className="max-w-sm text-sm whitespace-normal">
        <summary className="cursor-pointer font-semibold">
          E’lonni tekshirish
        </summary>
        <p className="my-3 break-words whitespace-pre-wrap">{revision}</p>
        <button
          disabled={pending}
          className="bg-primary rounded-xl px-3 py-2 text-black"
          onClick={() =>
            start(async () => {
              const result = await approveJobRevision(reportId);
              if (!result.ok)
                setError(
                  "E’lon o‘zgargan yoki ko‘rib chiqilgan. Sahifani yangilang.",
                );
            })
          }
        >
          Tasdiqlash va nashr qilish
        </button>
        <button
          disabled={pending}
          className="p-2"
          onClick={() => handle("action_taken")}
        >
          Nashrni rad etish
        </button>
        {error && <p role="alert">{error}</p>}
      </details>
    );
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("reviewed")}
          className="border-border rounded-md border px-2 py-1 text-xs disabled:opacity-40"
        >
          {s.review}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("dismissed")}
          className="border-border rounded-md border px-2 py-1 text-xs disabled:opacity-40"
        >
          {s.dismiss}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => handle("action_taken")}
          className="bg-destructive text-destructive-foreground rounded-md px-2 py-1 text-xs font-semibold disabled:opacity-40"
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
