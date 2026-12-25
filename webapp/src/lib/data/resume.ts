import "server-only";

import { isAuthSessionMissingError } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";

import {
  EMPTY_RESUME,
  type CertificateEntry,
  type EducationEntry,
  type ExperienceEntry,
  type ResumeDraft,
} from "./resume-draft";
import { hasSupabase } from "./supabase-env";

export {
  EMPTY_RESUME,
  type CertificateEntry,
  type EducationEntry,
  type ExperienceEntry,
  type ResumeDraft,
} from "./resume-draft";

function yearOf(v: unknown): number | null {
  if (typeof v !== "string" || !v) return null;
  const iso = /^(\d{4})/.exec(v.trim());
  if (iso) {
    const y = Number(iso[1]);
    return Number.isInteger(y) ? y : null;
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.getUTCFullYear();
}

function monthOf(v: unknown): number | null {
  if (typeof v !== "string" || !v) return null;
  const iso = /^\d{4}-(\d{2})/.exec(v.trim());
  if (iso) {
    const m = Number(iso[1]);
    return m >= 1 && m <= 12 ? m : null;
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.getUTCMonth() + 1;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

async function readSkills(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<string[] | undefined> {
  try {
    const { data, error } = await supabase
      .from("profile_skills")
      .select("skills(name)")
      .eq("profile_id", userId);
    if (error || !Array.isArray(data)) return undefined;
    return data
      .map((row) => str((row as { skills?: { name?: unknown } }).skills?.name))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return undefined;
  }
}

/** Pre-fills the wizard from the signed-in user's existing profile. */
export async function getMyResume(): Promise<ResumeDraft> {
  if (!hasSupabase()) return EMPTY_RESUME;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    // No session is a guest, not a failure: getUser() reports it as
    // AuthSessionMissingError, which used to error out a signed-out visitor
    // (the résumé wizard rendered the error page instead of the form).
    if (authError && !isAuthSessionMissingError(authError)) {
      throw new Error("Resume auth check failed", { cause: authError });
    }
    if (!user) return EMPTY_RESUME;

    const [profileRes, eduRes, expRes, certRes] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "full_name, headline, phone, languages, summary, summary_ai_generated, desired_positions, desired_region, desired_district, city, experience_level, desired_pay_min, desired_pay_currency",
        )
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("educations")
        .select("id, school, degree, field, start_date, end_date, is_current")
        .eq("profile_id", user.id)
        .order("end_date", { ascending: false, nullsFirst: true }),
      supabase
        .from("experiences")
        .select(
          "id, title, company_name, start_date, end_date, is_current, description",
        )
        .eq("profile_id", user.id)
        .order("end_date", { ascending: false, nullsFirst: true }),
      supabase
        .from("certifications")
        .select("id, name, issuer, issued_date, expiry_date")
        .eq("profile_id", user.id)
        .order("issued_date", { ascending: false, nullsFirst: false }),
    ]);
    // Read apart: without them the résumé still opens, and an unknown list is
    // never saved over the stored one.
    const skills = await readSkills(supabase, user.id);

    if (profileRes.error) {
      throw new Error("Profile query failed", { cause: profileRes.error });
    }
    if (eduRes.error) {
      throw new Error("Educations query failed", { cause: eduRes.error });
    }
    if (expRes.error) {
      throw new Error("Experiences query failed", { cause: expRes.error });
    }
    if (certRes.error) {
      throw new Error("Certifications query failed", { cause: certRes.error });
    }

    const r = (profileRes.data ?? {}) as Record<string, unknown>;

    const educations: EducationEntry[] = (eduRes.data ?? []).map((e) => {
      const row = e as Record<string, unknown>;
      return {
        id: str(row.id) || undefined,
        institution: str(row.school),
        degree: str(row.degree),
        field: str(row.field),
        startYear: yearOf(row.start_date),
        endYear: yearOf(row.end_date),
        current: row.is_current === true,
      };
    });

    const experiences: ExperienceEntry[] = (expRes.data ?? []).map((e) => {
      const row = e as Record<string, unknown>;
      return {
        id: str(row.id) || undefined,
        title: str(row.title),
        companyName: str(row.company_name),
        description: str(row.description),
        startYear: yearOf(row.start_date),
        startMonth: monthOf(row.start_date),
        endYear: yearOf(row.end_date),
        endMonth: monthOf(row.end_date),
        current: row.is_current === true,
      };
    });

    const certificates: CertificateEntry[] = (certRes.data ?? []).map((c) => {
      const row = c as Record<string, unknown>;
      return {
        id: str(row.id) || undefined,
        name: str(row.name),
        organization: str(row.issuer),
        issuedYear: yearOf(row.issued_date),
        expiryYear: yearOf(row.expiry_date),
      };
    });

    const rawPositions = Array.isArray(r.desired_positions)
      ? (r.desired_positions as unknown[])
          .filter((p): p is string => typeof p === "string" && p.trim() !== "")
          .map((p) => p.trim())
      : [];
    const headline = str(r.headline).trim();
    const positions =
      rawPositions.length > 0 ? rawPositions : headline ? [headline] : [];

    const region = str(r.desired_region).trim() || null;
    const district = str(r.desired_district).trim() || null;
    const legacyCity = str(r.city).trim() || null;
    const city = district ?? (!region ? legacyCity : null);

    const summary = str(r.summary);
    const experienceLevel = str(r.experience_level);
    const languages =
      r.languages &&
      typeof r.languages === "object" &&
      !Array.isArray(r.languages)
        ? (r.languages as Record<string, string>)
        : {};

    const resumeExists =
      positions.length > 0 ||
      summary.trim() !== "" ||
      experienceLevel !== "" ||
      experiences.length > 0 ||
      educations.length > 0 ||
      certificates.length > 0;

    return {
      positions,
      fullName: str(r.full_name),
      region,
      city,
      experienceLevel,
      phone: str(r.phone),
      expectedSalary:
        typeof r.desired_pay_min === "number" && r.desired_pay_min > 0
          ? String(r.desired_pay_min)
          : "",
      currency: str(r.desired_pay_currency) === "USD" ? "USD" : "UZS",
      summary,
      summaryAiGenerated: r.summary_ai_generated === true,
      languages,
      experiences,
      educations,
      certificates,
      skills,
      resumeExists,
    };
  } catch (e) {
    console.error("Failed to read user resume:", e);
    throw new Error("Resume unavailable", { cause: e });
  }
}
