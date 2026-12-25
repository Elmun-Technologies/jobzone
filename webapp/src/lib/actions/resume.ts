"use server";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { routing } from "@/i18n/routing";
import type { ResumeDraft } from "@/lib/data/resume-draft";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

export interface SaveResumeResult {
  ok?: boolean;
  signedOut?: boolean;
  error?: boolean;
  conflict?: boolean;
}

const VALID_EXP_LEVELS = new Set(["none", "under_1", "1_3", "3_5", "5_plus"]);

const clean = (v: string | null | undefined): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
};

function toIsoDate(
  year: number | null | undefined,
  month: number | null | undefined = 1,
): string | null {
  if (
    typeof year !== "number" ||
    !Number.isInteger(year) ||
    year < 1900 ||
    year > 2100
  ) {
    return null;
  }
  const safeMonth =
    typeof month === "number" &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12
      ? month
      : 1;
  return `${String(year).padStart(4, "0")}-${String(safeMonth).padStart(2, "0")}-01`;
}

export async function saveResume(
  draft: ResumeDraft,
): Promise<SaveResumeResult> {
  if (!hasSupabase()) return { error: true };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    // No session is a guest, not a failure: getUser() reports it as
    // AuthSessionMissingError, which used to error out a signed-out visitor
    // (the résumé wizard rendered the error page instead of the form).
    if (authError && !isAuthSessionMissingError(authError))
      return { error: true };
    if (!user) return { signedOut: true };

    const positions = Array.from(
      new Set(
        (Array.isArray(draft.positions) ? draft.positions : [])
          .filter((p): p is string => typeof p === "string")
          .map((p) => p.trim())
          .filter(Boolean),
      ),
    ).slice(0, 3);

    const rawPay = String(draft.expectedSalary ?? "").replace(/\s+/g, "");
    const pay = rawPay === "" ? NaN : Number(rawPay);

    const rawExp = clean(draft.experienceLevel);
    const experienceLevel =
      rawExp && VALID_EXP_LEVELS.has(rawExp) ? rawExp : null;

    const region = clean(draft.region);
    const district = clean(draft.city);

    const languages: Record<string, string> = {};
    if (
      draft.languages &&
      typeof draft.languages === "object" &&
      !Array.isArray(draft.languages)
    ) {
      for (const [code, lvl] of Object.entries(draft.languages)) {
        const cleanCode = code.trim();
        const cleanLvl = typeof lvl === "string" ? lvl.trim() : "";
        if (cleanCode && cleanLvl && cleanLvl !== "none") {
          languages[cleanCode] = cleanLvl;
        }
      }
    }

    const educations = (Array.isArray(draft.educations) ? draft.educations : [])
      .filter(
        (e) =>
          typeof e?.institution === "string" && e.institution.trim() !== "",
      )
      .map((e) => ({
        id: clean(e.id),
        school: e.institution.trim(),
        degree: clean(e.degree),
        field: clean(e.field),
        start_date: toIsoDate(e.startYear),
        end_date: e.current ? null : toIsoDate(e.endYear),
        is_current: e.current === true,
      }));

    const experiences = (
      Array.isArray(draft.experiences) ? draft.experiences : []
    )
      .filter((e) => typeof e?.title === "string" && e.title.trim() !== "")
      .map((e) => ({
        id: clean(e.id),
        title: e.title.trim(),
        company_name: clean(e.companyName),
        description: clean(e.description),
        start_date: toIsoDate(e.startYear, e.startMonth),
        end_date: e.current ? null : toIsoDate(e.endYear, e.endMonth),
        is_current: e.current === true,
      }));

    const certifications = (
      Array.isArray(draft.certificates) ? draft.certificates : []
    )
      .filter((c) => typeof c?.name === "string" && c.name.trim() !== "")
      .map((c) => ({
        id: clean(c.id),
        name: c.name.trim(),
        issuer: clean(c.organization),
        issued_date: toIsoDate(c.issuedYear),
        expiry_date: toIsoDate(c.expiryYear),
      }));

    const { data, error } = await supabase.rpc("save_my_resume", {
      p_payload: {
        expect_fresh: draft.resumeExists !== true,
        positions,
        full_name: clean(draft.fullName),
        desired_region: region,
        desired_district: district,
        city: district || region,
        experience_level: experienceLevel,
        phone: clean(draft.phone),
        desired_pay_min: Number.isFinite(pay) && pay > 0 ? pay : null,
        desired_pay_currency: draft.currency === "USD" ? "USD" : "UZS",
        languages,
        summary: clean(draft.summary),
        summary_ai_generated: draft.summaryAiGenerated === true,
        educations,
        experiences,
        certifications,
      },
    });

    if (error) {
      console.error("saveResume RPC error:", error);
      return { error: true };
    }

    const res = (data ?? {}) as { ok?: boolean; conflict?: boolean };
    if (res.conflict) {
      return { conflict: true };
    }
    if (!res.ok) {
      return { error: true };
    }

    if (Array.isArray(draft.skills)) {
      const skills = draft.skills
        .filter((s): s is string => typeof s === "string")
        .map((s) => s.replace(/\s+/g, " ").trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 50);
      // The résumé itself is saved: a failure here must not look like one of
      // the whole (saving again would meet the "already exists" guard).
      const saved = await supabase.rpc("save_my_skills", { p_names: skills });
      if (saved.error) console.error("save_my_skills failed:", saved.error);
    }

    for (const loc of routing.locales) {
      revalidatePath(`/${loc}/account`);
      revalidatePath(`/${loc}/account/resume`);
      revalidatePath(`/${loc}/account/recommended`);
      revalidatePath(`/${loc}/resumes/new`);
    }
    return { ok: true };
  } catch (e) {
    console.error("saveResume failed:", e);
    return { error: true };
  }
}
