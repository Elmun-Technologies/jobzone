"use client";

import { useState, useTransition } from "react";

import { decideVerification } from "@/lib/actions/admin/verification";

/**
 * Approve / turn down one verification request. A refusal carries a short
 * note the person sees on their verification page.
 */
export function VerificationActions({ profileId }: { profileId: string }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handle(approve: boolean) {
    setError(null);
    start(async () => {
      const res = await decideVerification(profileId, approve, note);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="min-w-48 space-y-1.5">
      <input
        type="text"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Izoh (rad etilsa koʻrinadi)"
        aria-label="Izoh"
        className="border-border bg-background w-full rounded-md border px-2 py-1 text-xs"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => handle(true)}
          className="bg-primary text-primary-foreground rounded-md px-2 py-1 text-xs font-semibold disabled:opacity-40"
        >
          Tasdiqlash
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => handle(false)}
          className="border-border rounded-md border px-2 py-1 text-xs disabled:opacity-40"
        >
          Rad etish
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
