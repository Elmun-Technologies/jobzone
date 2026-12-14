"use server";

import { revalidatePath } from "next/cache";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

/**
 * AI screening actions (0121/0123). The candidate's steps and the employer's
 * settings are definer RPCs that check the caller; the interview itself is the
 * `screening-agent` edge function, called with the candidate's own session.
 * Nothing here returns a score to the candidate: the RPCs have none to give.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CandidateError =
  /** The step is no longer open (answered elsewhere, or closed). */
  | "closed"
  /** The invitation's time ran out. */
  | "expired"
  /** The test's time ran out before it was sent. */
  | "timeOver"
  /** The agent is busy or off; the answer is kept, try again. */
  | "unavailable"
  | "rateLimited"
  | "failed";

export interface CandidateResult {
  ok: boolean;
  error?: CandidateError;
}

function candidateError(message: string | undefined): CandidateError {
  const m = message ?? "";
  if (m.includes("screening_expired")) return "expired";
  if (m.includes("test_time_over")) return "timeOver";
  if (m.includes("screening_not_open") || m.includes("not authorized")) {
    return "closed";
  }
  return "failed";
}

function touchCandidate(locale: string, applicationId: string) {
  revalidatePath(`/${locale}/account/applications`);
  revalidatePath(`/${locale}/account/applications/${applicationId}/screening`);
}

/** Consent: the test starts and its clock runs from this moment. */
export async function startScreening(
  applicationId: string,
  lang: "uz" | "ru",
  locale: string,
): Promise<CandidateResult> {
  if (!hasSupabase() || !UUID_RE.test(applicationId)) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("screening_start", {
      p_application: applicationId,
      p_lang: lang === "ru" ? "ru" : "uz",
    });
    touchCandidate(locale, applicationId);
    if (error) {
      console.error("startScreening failed", error.message);
      return { ok: false, error: candidateError(error.message) };
    }
    return { ok: true };
  } catch (e) {
    console.error("startScreening failed", e);
    return { ok: false, error: "failed" };
  }
}

/** The candidate says no; the application itself stays. */
export async function declineScreening(
  applicationId: string,
  locale: string,
): Promise<CandidateResult> {
  if (!hasSupabase() || !UUID_RE.test(applicationId)) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("screening_decline", {
      p_application: applicationId,
    });
    touchCandidate(locale, applicationId);
    if (error) {
      console.error("declineScreening failed", error.message);
      return { ok: false, error: candidateError(error.message) };
    }
    return { ok: true };
  } catch (e) {
    console.error("declineScreening failed", e);
    return { ok: false, error: "failed" };
  }
}

/** The test's answers, graded by the database (the key is never served). */
export async function submitScreeningTest(
  applicationId: string,
  answers: number[],
  locale: string,
): Promise<CandidateResult> {
  if (
    !hasSupabase() ||
    !UUID_RE.test(applicationId) ||
    !Array.isArray(answers) ||
    answers.length > 100 ||
    !answers.every((a) => Number.isInteger(a) && a >= -1 && a < 20)
  ) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("screening_submit_test", {
      p_application: applicationId,
      p_answers: answers,
    });
    touchCandidate(locale, applicationId);
    if (error) {
      console.error("submitScreeningTest failed", error.message);
      return { ok: false, error: candidateError(error.message) };
    }
    return { ok: true };
  } catch (e) {
    console.error("submitScreeningTest failed", e);
    return { ok: false, error: "failed" };
  }
}

export interface TurnResult extends CandidateResult {
  /** The agent's next question, or its closing words. */
  reply?: string;
  /** The interview is over. */
  done?: boolean;
}

/**
 * One step of the interview: an empty text starts or resumes it, otherwise the
 * answer is recorded and the next question comes back. An answer that reached
 * the server is kept even when the agent could not reply (`unavailable`), so
 * the candidate sends an empty turn to go on, not the answer again.
 */
export async function interviewTurn(
  applicationId: string,
  text: string,
  locale: string,
): Promise<TurnResult> {
  if (!hasSupabase() || !UUID_RE.test(applicationId)) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<{
      ok?: boolean;
      reply?: string;
      done?: boolean;
      error?: string;
    }>("screening-agent", {
      body: {
        action: "turn",
        application_id: applicationId,
        text: String(text ?? "").slice(0, 2000),
      },
    });
    if (error || !data?.ok) {
      // A non-2xx answer carries its JSON body on the error's response.
      let code = data?.error ?? "";
      const res = (error as { context?: unknown } | null)?.context;
      if (!code && res instanceof Response) {
        try {
          code = String((await res.clone().json())?.error ?? "");
        } catch {
          // Not JSON: an infrastructure error page.
        }
      }
      if (code !== "unavailable") {
        console.error("interviewTurn failed", code || error?.message);
      }
      return {
        ok: false,
        error:
          code === "not_open" || code === "not_found"
            ? "closed"
            : code === "unavailable"
              ? "unavailable"
              : code === "rate_limited"
                ? "rateLimited"
                : "failed",
      };
    }
    if (data.done) touchCandidate(locale, applicationId);
    return {
      ok: true,
      reply: typeof data.reply === "string" ? data.reply : "",
      done: data.done === true,
    };
  } catch (e) {
    console.error("interviewTurn failed", e);
    return { ok: false, error: "failed" };
  }
}

// ── The employer ───────────────────────────────────────────────────────────

export type EmployerError =
  /** No plan interviews and no pack: buy one first. */
  | "locked"
  /** The platform switch is off. */
  | "disabled"
  | "insufficientFunds"
  | "failed";

export interface EmployerResult {
  ok: boolean;
  error?: EmployerError;
}

function employerError(message: string | undefined): EmployerError {
  const m = message ?? "";
  if (m.includes("entitlement_required")) return "locked";
  if (m.includes("ai_screening_disabled")) return "disabled";
  if (m.includes("insufficient_funds")) return "insufficientFunds";
  return "failed";
}

/** Turns screening on or off for a vacancy; applies to applications from now on. */
export async function setJobScreening(
  jobId: string,
  input: { track: string; enabled: boolean; shortlistSize: number },
  locale: string,
): Promise<EmployerResult> {
  const size = Math.trunc(Number(input.shortlistSize));
  if (
    !hasSupabase() ||
    !UUID_RE.test(jobId) ||
    !/^[a-z_]{2,40}$/.test(input.track) ||
    !(size >= 1 && size <= 20)
  ) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_job_screening", {
      p_job: jobId,
      p_track: input.track,
      p_enabled: input.enabled === true,
      p_shortlist_size: size,
    });
    if (error) {
      console.error("setJobScreening failed", error.message);
      return { ok: false, error: employerError(error.message) };
    }
    revalidatePath(`/${locale}/employer/jobs/${jobId}/screening`);
    return { ok: true };
  } catch (e) {
    console.error("setJobScreening failed", e);
    return { ok: false, error: "failed" };
  }
}

/** A pack of AI interviews, paid from the Hamyon. */
export async function buyScreeningPack(
  size: number,
  locale: string,
  jobId?: string,
): Promise<EmployerResult> {
  if (!hasSupabase() || !Number.isInteger(size) || size < 1 || size > 9999) {
    return { ok: false, error: "failed" };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("buy_screening_pack", {
      p_size: size,
    });
    if (error) {
      console.error("buyScreeningPack failed", error.message);
      return { ok: false, error: employerError(error.message) };
    }
    revalidatePath(`/${locale}/employer/wallet`);
    if (jobId && UUID_RE.test(jobId)) {
      revalidatePath(`/${locale}/employer/jobs/${jobId}/screening`);
    }
    return { ok: true };
  } catch (e) {
    console.error("buyScreeningPack failed", e);
    return { ok: false, error: "failed" };
  }
}
