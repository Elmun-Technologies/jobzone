"use server";

import { redirect } from "next/navigation";

import { confirmationSuffix } from "@/lib/confirmation";
import { createClient } from "@/lib/supabase/server";

export interface ApplyState {
  error?: string;
  signedOut?: boolean;
}

/**
 * Submits a job application for the signed-in user. Screening answers arrive as
 * `answer:<questionId>` fields. The DB triggers seed the status timeline and
 * bump applicants_count; current_status defaults to 'submitted'.
 *
 * Guest-first: a visitor can fill this out without being signed in. If they
 * aren't authenticated at submit-time, this returns `signedOut` instead of
 * redirecting, so the caller can stash the filled form and send them to sign
 * in without losing the cover letter / answers.
 */
export async function applyToJob(
  _prev: ApplyState,
  formData: FormData,
): Promise<ApplyState> {
  const jobId = (formData.get("jobId") ?? "").toString();
  const locale = (formData.get("locale") ?? "uz").toString();
  const coverLetter = (formData.get("coverLetter") ?? "").toString().trim();
  if (!jobId) return { error: "unknown" };

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { signedOut: true };

    // Read the current, open listing rather than trusting a stale form. The
    // database remains the authority for access and duplicate protection.
    const { data: job, error: jobError } = await supabase
      .from("job_feed")
      .select("screening_questions, require_cover_letter")
      .eq("id", jobId)
      .eq("status", "open")
      .maybeSingle();
    if (jobError) throw jobError;
    if (!job) return { error: "closed" };

    const answers: Record<string, string> = {};
    for (const [key, value] of formData.entries()) {
      if (key.startsWith("answer:"))
        answers[key.slice("answer:".length)] = value.toString();
    }
    const listing = job as {
      screening_questions?: unknown;
      require_cover_letter?: unknown;
    };
    if (listing.require_cover_letter === true && !coverLetter)
      return { error: "requirements" };
    const questions = Array.isArray(listing.screening_questions)
      ? listing.screening_questions
      : [];
    for (const raw of questions) {
      if (!raw || typeof raw !== "object") continue;
      const q = raw as {
        id?: unknown;
        required?: unknown;
        type?: unknown;
        options?: unknown;
      };
      if (q.required !== true) continue;
      if (typeof q.id !== "string" || !q.id) return { error: "requirements" };
      const answer = (answers[q.id] ?? "").trim();
      if (!answer) return { error: "requirements" };
      if (q.type === "yesno" && !["yes", "no"].includes(answer))
        return { error: "requirements" };
      if (
        (q.type === "choice" || q.type === "multiple_choice") &&
        Array.isArray(q.options) &&
        q.options.length &&
        !q.options.includes(answer)
      )
        return { error: "requirements" };
    }

    const { error } = await supabase.from("applications").insert({
      job_id: jobId,
      applicant_id: user.id,
      cover_letter: coverLetter || null,
      answers,
    });
    if (error) {
      if (error.code === "23505") return { error: "duplicate" };
      if (
        error.code === "P0001" &&
        error.message === "application_job_unavailable"
      )
        return { error: "closed" };
      if (
        error.code === "P0001" &&
        error.message === "application_requirements_changed"
      )
        return { error: "requirements" };
      // A premium vacancy in its subscribers-only window (0109).
      if (error.code === "P0001" && error.message === "early_access_required")
        return { error: "earlyAccess" };
      throw error;
    }
  } catch (e) {
    console.error("applyToJob failed", e);
    return { error: "unknown" };
  }

  redirect(
    `/${locale}/account/applications?applied=1${confirmationSuffix(formData)}`,
  );
}

export interface QuickApplyState {
  ok?: boolean;
  signedOut?: boolean;
  /** No usable résumé yet — the caller routes to the résumé builder. */
  needsResume?: boolean;
  /** The job has required screening (or wants a cover letter) — needs the
   * full form; the caller routes there. */
  needsForm?: boolean;
  duplicate?: boolean;
  /** Subscribers-only window of a premium vacancy (0109). */
  earlyAccess?: boolean;
  error?: boolean;
}

/**
 * One-click apply using the seeker's existing profile as their résumé — no
 * cover letter, no answers. This is the "find a job on the map, apply in one
 * tap" path. It only completes when the application needs nothing typed:
 *  - signed in (else `signedOut`),
 *  - has a résumé for the employer to see (else `needsResume`),
 *  - the job has no REQUIRED screening question and doesn't ask for a cover
 *    letter (else `needsForm` → the full apply form).
 * Everything it can't satisfy is reported, not forced, so the caller can route
 * the seeker to fix it and come back.
 */
export async function quickApply(jobId: string): Promise<QuickApplyState> {
  if (!jobId) return { error: true };

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { signedOut: true };

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("full_name, onboarding_complete")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    const p = (profile ?? {}) as {
      full_name?: unknown;
      onboarding_complete?: unknown;
    };
    const hasResume =
      p.onboarding_complete === true ||
      (typeof p.full_name === "string" && p.full_name.trim() !== "");
    if (!hasResume) return { needsResume: true };

    const { data: job, error: jobError } = await supabase
      .from("job_feed")
      .select("screening_questions, require_cover_letter")
      .eq("id", jobId)
      .eq("status", "open")
      .maybeSingle();
    if (jobError) throw jobError;
    if (!job) return { error: true };
    const j = job as {
      screening_questions?: unknown;
      require_cover_letter?: unknown;
    };
    const questions = Array.isArray(j.screening_questions)
      ? j.screening_questions
      : [];
    if (
      j.require_cover_letter === true ||
      questions.some((q) => q && typeof q === "object" && q.required === true)
    ) {
      return { needsForm: true };
    }

    const { error } = await supabase.from("applications").insert({
      job_id: jobId,
      applicant_id: user.id,
      cover_letter: null,
      answers: {},
    });
    if (error) {
      if (error.code === "23505") return { duplicate: true };
      if (
        error.code === "P0001" &&
        error.message === "application_requirements_changed"
      )
        return { needsForm: true };
      if (error.code === "P0001" && error.message === "early_access_required")
        return { earlyAccess: true };
      throw error;
    }
    return { ok: true };
  } catch (e) {
    console.error("quickApply failed", e);
    return { error: true };
  }
}
