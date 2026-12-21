"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { Button } from "@/components/ui/button";
import { reviewCompanyClaim } from "@/lib/actions/admin/company-claims";
import { adminStrings } from "@/lib/admin/strings";

export function CompanyClaimReview({ claimId }: { claimId: string }) {
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const approval = decision === "approve";

  if (stale) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert">{error}</p>
        <Button variant="outline" size="sm" onClick={() => router.refresh()}>
          Roʻyxatni yangilash
        </Button>
      </div>
    );
  }
  if (done) {
    return (
      <p role="status" className="text-sm font-semibold">
        {approval ? "Egalik oʻtkazildi." : "Ariza rad etildi."}
      </p>
    );
  }
  if (!decision) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setDecision("approve")}>
          Egalikni tasdiqlash
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setDecision("reject")}
        >
          Rad etish
        </Button>
      </div>
    );
  }

  const ready = (!approval || verified) && [...note.trim()].length >= 5;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || !ready) return;
        setError("");
        start(async () => {
          try {
            const result = await reviewCompanyClaim(claimId, approval, note);
            if (!result.ok) {
              setError(result.error);
              setStale(!!result.stale);
            } else setDone(true);
          } catch {
            setError(adminStrings.actionFailed);
          }
        });
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-3 text-sm">
        {approval && (
          <>
            <p>
              Arizachi shu kompaniyani boshqarish huquqini oladi. Kompaniya
              uchun qolgan arizalar yopiladi. Tasdiqlangan kompaniya belgisi
              alohida beriladi.
            </p>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                required
                checked={verified}
                onChange={(event) => setVerified(event.target.checked)}
                className="mt-1"
              />
              Kompaniyaning mustaqil manbadan topilgan rasmiy aloqa kanali
              orqali arizachining vakolatini tekshirdim.
            </label>
          </>
        )}
        <label className="block font-medium">
          {approval
            ? "Tekshiruv asosi (faqat administratorlar koʻradi)"
            : "Rad etish sababi (arizachiga koʻrinadi)"}
          <textarea
            required
            minLength={5}
            maxLength={1000}
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="border-border bg-background mt-2 block w-full rounded-lg border p-3 font-normal"
          />
        </label>
        <p className="text-muted-foreground text-xs">
          5–1000 belgi.{" "}
          {approval
            ? "Qaysi manba va tekshiruv usuliga tayanganingizni yozing."
            : "Nima tasdiqlanmaganini va uni qanday tuzatishni tushuntiring."}{" "}
          Maxfiy maʼlumotlarni kiritmang.
        </p>
        <div className="flex flex-wrap gap-2">
          <ConfirmSubmit size="sm" disabled={!ready || pending}>
            {pending
              ? "Saqlanmoqda…"
              : approval
                ? "Egalikni oʻtkazish"
                : "Sababni yuborish"}
          </ConfirmSubmit>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              // An internal verification note must never become an applicant-facing reason.
              setNote("");
              setVerified(false);
              setDecision(null);
              setError("");
            }}
          >
            {adminStrings.cancel}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
