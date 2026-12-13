"use client";

import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

// Locale-aware router so the sign-in detour keeps the active locale (the plain
// next/navigation router dropped the prefix → /uz guest landed on a re-resolved
// /sign-in in the wrong language).
import { useRouter } from "@/i18n/navigation";

import { buttonVariants } from "@/components/ui/button";
import { applyToJob, type ApplyState } from "@/lib/actions/apply";
import { track } from "@/lib/analytics/track";
import type { ScreeningQuestion } from "@/lib/data/types";
import { registerDraftCapture } from "@/lib/draft-stash";
import { cn } from "@/lib/utils";

const fieldClass =
  "w-full rounded-lg border border-border bg-background p-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Where an in-progress application is parked while a guest signs in at
// submit-time (keyed per job so applying to several jobs as a guest, one
// after another, can't cross-contaminate).
const stashKey = (jobId: string) => `yolla-apply-draft:${jobId}`;

interface Stashed {
  coverLetter: string;
  answers: Record<string, string>;
}

function readDraft(data: FormData): Stashed {
  const answers: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (key.startsWith("answer:"))
      answers[key.slice("answer:".length)] = value.toString();
  }
  return { coverLetter: (data.get("coverLetter") ?? "").toString(), answers };
}

export function ApplyForm({
  jobId,
  questions,
  requireCoverLetter = false,
}: {
  jobId: string;
  questions: ScreeningQuestion[];
  requireCoverLetter?: boolean;
}) {
  const t = useTranslations("apply");
  const locale = useLocale();
  const router = useRouter();
  const submitted = useRef<FormData | null>(null);
  const [state, action, pending] = useActionState<ApplyState, FormData>(
    (previous, data) => {
      submitted.current = data;
      return applyToJob(previous, data);
    },
    {},
  );
  const [restored, setRestored] = useState<Stashed | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [formVersion, setFormVersion] = useState(0);

  // Auth-last: if the guest signed in at submit-time and came back, restore
  // the cover letter + answers they'd filled (stashed below) so nothing is
  // lost to the sign-in detour — they just submit once more.
  useEffect(() => {
    const key = stashKey(jobId);
    const saved = sessionStorage.getItem(key);
    if (!saved) return;
    sessionStorage.removeItem(key);
    // Restoring client-only storage after mount is intentional here (a lazy
    // initializer would desync SSR hydration).
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRestored(JSON.parse(saved) as Stashed);
    } catch {
      // Ignore a malformed stash.
    }
  }, [jobId]);

  const stashCurrent = useCallback(() => {
    if (!formRef.current) return;
    sessionStorage.setItem(
      stashKey(jobId),
      JSON.stringify(readDraft(new FormData(formRef.current))),
    );
  }, [jobId]);

  // Changing language remounts this form; park the draft so the remount
  // restores it through the effect above.
  useEffect(() => registerDraftCapture(stashCurrent), [stashCurrent]);

  useEffect(() => {
    if (!state.signedOut || !submitted.current) return;
    sessionStorage.setItem(
      stashKey(jobId),
      JSON.stringify(readDraft(submitted.current)),
    );
    router.push(
      `/sign-in?next=${encodeURIComponent(`/${locale}/jobs/${jobId}/apply`)}`,
    );
  }, [state.signedOut, jobId, locale, router, stashCurrent]);

  // React resets the uncontrolled form after any resolved action, even an
  // error. Remount from the submitted snapshot, including on repeated errors.
  useEffect(() => {
    if (!state.error || !submitted.current) return;
    setRestored(readDraft(submitted.current));
    setFormVersion((version) => version + 1);
  }, [state]);

  // The success path redirects (server-side) so we never see an `ok`
  // state — fire the conversion at submit-intent time via onSubmit
  // below. Duplicate is the one server-visible failure that stays
  // client-side; the "user tried to apply" signal is what we track.

  const errorMsg =
    state.error === "duplicate"
      ? t("errDuplicate")
      : state.error === "requirements"
        ? t("errRequirements")
        : state.error === "closed"
          ? t("errClosed")
          : state.error === "earlyAccess"
            ? t("errEarlyAccess")
            : state.error
              ? t("errUnknown")
              : undefined;

  return (
    <form
      // Uncontrolled fields only read defaultValue on mount, so a fresh key
      // forces a remount once the restored draft lands (a moment after the
      // initial paint) — otherwise a value restored via sessionStorage would
      // never reach the DOM.
      key={`${restored ? "restored" : "initial"}-${formVersion}`}
      ref={formRef}
      action={action}
      onSubmit={() => {
        // Fires just before the server action runs — the intent-to-apply
        // signal used as the funnel-bottom conversion. GA4 / Meta count
        // this even when the server later 4xxs, matching how other job
        // sites report "apply submit" in their SEM dashboards.
        track("job_apply_submit", { job_id: jobId, path: "form" });
      }}
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="locale" value={locale} />

      <label className="block">
        <span className="text-foreground mb-1 block text-sm font-medium">
          {t("coverLetter")}{" "}
          {requireCoverLetter ? (
            " *"
          ) : (
            <span className="text-muted-foreground">({t("optional")})</span>
          )}
        </span>
        <textarea
          name="coverLetter"
          required={requireCoverLetter}
          rows={6}
          defaultValue={restored?.coverLetter}
          placeholder={t("coverLetterPlaceholder")}
          className={fieldClass}
        />
      </label>

      {questions.map((q) => (
        <label key={q.id} className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {q.label}
            {q.required ? " *" : ""}
          </span>
          {q.type === "yesno" ? (
            <select
              name={`answer:${q.id}`}
              required={q.required}
              defaultValue={restored?.answers[q.id] ?? ""}
              className={cn(fieldClass, "h-11")}
            >
              <option value="" disabled>
                —
              </option>
              <option value="yes">{t("yes")}</option>
              <option value="no">{t("no")}</option>
            </select>
          ) : /* Mobile posts `multiple_choice` where web posts `choice`; a
                 candidate on web was shown a blank text box for a
                 mobile-authored question instead of its options. */
          (q.type === "choice" || q.type === "multiple_choice") &&
            q.options &&
            q.options.length > 0 ? (
            <select
              name={`answer:${q.id}`}
              required={q.required}
              defaultValue={restored?.answers[q.id] ?? ""}
              className={cn(fieldClass, "h-11")}
            >
              <option value="" disabled>
                —
              </option>
              {q.options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={`answer:${q.id}`}
              type="text"
              inputMode={q.type === "number" ? "numeric" : undefined}
              required={q.required}
              defaultValue={restored?.answers[q.id]}
              className={cn(fieldClass, "h-11")}
            />
          )}
        </label>
      ))}

      {errorMsg ? (
        <div>
          <p role="alert" className="text-destructive text-sm font-medium">
            {errorMsg}
          </p>
          {state.error === "requirements" ? (
            <button
              type="button"
              className="text-primary-ink mt-2 text-sm font-medium underline"
              onClick={() => {
                stashCurrent();
                window.location.reload();
              }}
            >
              {t("refreshRequirements")}
            </button>
          ) : null}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "ink", size: "lg" }))}
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {t("submit")}
      </button>
    </form>
  );
}
