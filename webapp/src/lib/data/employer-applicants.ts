import "server-only";

import { canFindCandidates, jobWorkplace } from "@/lib/employer-hunt";
import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

export interface Applicant {
  applicationId: string;
  applicantId: string;
  status: string;
  appliedAt: string | null;
  /** Sent on a plan with application priority (0115); listed first. */
  priority: boolean;
  coverLetter: string | null;
  answers: Record<string, string>;
  name: string;
  headline: string | null;
  avatarUrl: string | null;
}

export interface CompanyCandidate {
  applicationId: string;
  applicantId: string;
  jobId: string;
  jobTitle: string;
  status: string;
  appliedAt: string | null;
  priority: boolean;
  name: string;
  headline: string | null;
  avatarUrl: string | null;
}

export interface RecommendedCandidate {
  id: string;
  name: string;
  headline: string | null;
  avatarUrl: string | null;
  city: string | null;
  workerVerified: boolean;
  score: number;
  sameCity: boolean;
  roleMatch: boolean;
  skillsMatched: number;
  /** The paid shortlists use their own RPC and have no location rating. */
  locationLevel?: 0 | 1 | 2;
  desiredRegion?: string | null;
  desiredDistrict?: string | null;
  availability?: "immediate" | "two_weeks" | "flexible" | null;
}

export interface ApplicantDetail {
  applicationId: string;
  applicantId: string;
  status: string;
  appliedAt: string | null;
  coverLetter: string | null;
  answers: Record<string, string>;
  name: string;
  headline: string | null;
  avatarUrl: string | null;
  city: string | null;
  workerVerified: boolean;
}

export type HuntVacancy = {
  id: string;
  title: string;
  workplace: string | null;
};

/** Kept for callers that need the inbox alone. */
export async function getCompanyCandidates(
  companyId: string,
  limit = 100,
): Promise<CompanyCandidate[]> {
  return (await getCandidateHub(companyId, limit)).candidates;
}

/**
 * Recent applicants across ALL of a company's jobs (the "Nomzodlar" hub).
 * RLS on `applications` already restricts reads to the job owner; scoping the
 * query to the company's own job ids keeps it correct if an owner has more
 * than one company. Public applicant fields come from profiles_public.
 */
export async function getCandidateHub(
  companyId: string,
  limit = 100,
): Promise<{ vacancies: HuntVacancy[]; candidates: CompanyCandidate[] }> {
  const vacancies: HuntVacancy[] = [];
  if (!hasSupabase()) return { vacancies, candidates: [] };
  try {
    const supabase = await createClient();
    const { data: jobRows, error: jobErr } = await supabase
      .from("jobs")
      .select(
        "id, title, status, blocked_at, expires_at, region, district, city",
      )
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });
    if (jobErr) throw jobErr;
    const titles = new Map<string, string>();
    for (const j of jobRows ?? []) {
      const r = j as Record<string, unknown>;
      const id = String(r.id);
      const title = String(r.title ?? "");
      titles.set(id, title);
      if (canFindCandidates(r)) {
        vacancies.push({ id, title, workplace: jobWorkplace(r) });
      }
    }
    if (titles.size === 0) return { vacancies, candidates: [] };

    const { data: apps, error } = await supabase
      .from("applications")
      .select("id, current_status, applied_at, priority, applicant_id, job_id")
      .in("job_id", [...titles.keys()])
      .order("applied_at", { ascending: false })
      .limit(limit);
    if (error) throw error;

    const rows = (apps ?? []).map((a) => a as Record<string, unknown>);
    const ids = [...new Set(rows.map((r) => String(r.applicant_id)))];

    const profiles = new Map<string, Record<string, unknown>>();
    if (ids.length) {
      const { data: profs, error: profileError } = await supabase
        .from("profiles_public")
        .select("id, full_name, headline, avatar_url")
        .in("id", ids);
      if (profileError) throw profileError;
      for (const p of profs ?? []) {
        const pr = p as Record<string, unknown>;
        profiles.set(String(pr.id), pr);
      }
    }

    const candidates = rows.map((r) => {
      const p = profiles.get(String(r.applicant_id));
      return {
        applicationId: String(r.id),
        applicantId: String(r.applicant_id),
        jobId: String(r.job_id),
        jobTitle: titles.get(String(r.job_id)) ?? "",
        status: String(r.current_status ?? "submitted"),
        appliedAt: typeof r.applied_at === "string" ? r.applied_at : null,
        priority: r.priority === true,
        name: p?.full_name ? String(p.full_name) : "—",
        headline: p?.headline ? String(p.headline) : null,
        avatarUrl: p?.avatar_url ? String(p.avatar_url) : null,
      };
    });
    return { vacancies, candidates };
  } catch (e) {
    console.error("getCandidateHub failed", e);
    throw new Error("Company candidates unavailable", { cause: e });
  }
}

/** A job's title + owning company (so the page can confirm ownership) plus its
 *  screening questions as an id→label map (to caption applicant answers). */
export async function getJobTitleAndCompany(jobId: string): Promise<{
  title: string;
  companyId: string;
  workplace: string | null;
  canHunt: boolean;
  questionLabels: Record<string, string>;
} | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("jobs")
      .select(
        "title, company_id, screening_questions, status, blocked_at, expires_at, region, district, city",
      )
      .eq("id", jobId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const r = data as Record<string, unknown>;
    const questionLabels: Record<string, string> = {};
    if (Array.isArray(r.screening_questions)) {
      for (const raw of r.screening_questions) {
        if (raw && typeof raw === "object") {
          const q = raw as Record<string, unknown>;
          if (q.id && q.label) questionLabels[String(q.id)] = String(q.label);
        }
      }
    }
    return {
      title: String(r.title ?? ""),
      companyId: String(r.company_id),
      workplace: jobWorkplace(r),
      canHunt: canFindCandidates(r),
      questionLabels,
    };
  } catch (e) {
    console.error("getJobTitleAndCompany failed", e);
    throw new Error("Job details unavailable", { cause: e });
  }
}

/** Applicants for a job. RLS restricts to the job owner; applicant public
 *  profiles come from the column-safe profiles_public view. */
export async function getJobApplicants(jobId: string): Promise<Applicant[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data: apps, error } = await supabase
      .from("applications")
      .select(
        "id, current_status, applied_at, priority, cover_letter, answers, applicant_id",
      )
      .eq("job_id", jobId)
      .order("priority", { ascending: false })
      .order("applied_at", { ascending: false });
    if (error) throw error;

    const rows = (apps ?? []).map((a) => a as Record<string, unknown>);
    const ids = [...new Set(rows.map((r) => String(r.applicant_id)))];

    const profiles = new Map<string, Record<string, unknown>>();
    if (ids.length) {
      const { data: profs, error: profileError } = await supabase
        .from("profiles_public")
        .select("id, full_name, headline, avatar_url")
        .in("id", ids);
      if (profileError) throw profileError;
      for (const p of profs ?? []) {
        const pr = p as Record<string, unknown>;
        profiles.set(String(pr.id), pr);
      }
    }

    return rows.map((r) => {
      const p = profiles.get(String(r.applicant_id));
      return {
        applicationId: String(r.id),
        applicantId: String(r.applicant_id),
        status: String(r.current_status ?? "submitted"),
        appliedAt: typeof r.applied_at === "string" ? r.applied_at : null,
        priority: r.priority === true,
        coverLetter: typeof r.cover_letter === "string" ? r.cover_letter : null,
        answers:
          r.answers && typeof r.answers === "object"
            ? (r.answers as Record<string, string>)
            : {},
        name: p?.full_name ? String(p.full_name) : "—",
        headline: p?.headline ? String(p.headline) : null,
        avatarUrl: p?.avatar_url ? String(p.avatar_url) : null,
      };
    });
  } catch (e) {
    console.error("getJobApplicants failed", e);
    throw new Error("Job applicants unavailable", { cause: e });
  }
}

/**
 * Ranked candidate recommendations for a job — open-to-work seekers matched on
 * work area, role and skills by the `local_candidates` definer RPC,
 * gated to the job owner. Returns only public card fields. Database
 * errors propagate so they are not mistaken for an empty match list.
 */
export async function getRecommendedCandidates(
  jobId: string,
  fallback: { region: string; district: string | null } | null = null,
): Promise<RecommendedCandidate[]> {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("local_candidates", {
      p_job_id: jobId,
      p_region: fallback?.region ?? null,
      p_district: fallback?.district ?? null,
    });
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: r.full_name ? String(r.full_name) : "—",
      headline: r.headline ? String(r.headline) : null,
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      city: r.city ? String(r.city) : null,
      workerVerified: r.worker_verified === true,
      score: typeof r.score === "number" ? r.score : 0,
      sameCity: r.same_city === true,
      locationLevel:
        r.location_level === 2 || r.location_level === 1 ? r.location_level : 0,
      desiredRegion:
        typeof r.desired_region === "string" ? r.desired_region : null,
      desiredDistrict:
        typeof r.desired_district === "string" ? r.desired_district : null,
      availability:
        r.availability === "immediate" ||
        r.availability === "two_weeks" ||
        r.availability === "flexible"
          ? r.availability
          : null,
      roleMatch: r.role_match === true,
      skillsMatched:
        typeof r.skills_matched === "number" ? r.skills_matched : 0,
    }));
  } catch (e) {
    console.error("getRecommendedCandidates failed", e);
    throw new Error("Recommended candidates unavailable", { cause: e });
  }
}

/**
 * One application for a job + the applicant's column-safe public profile.
 * Scoped to `job_id` so the applications RLS (job owner only) confirms the
 * caller owns it; returns null if it isn't found / isn't the owner's. Backs the
 * per-applicant résumé page.
 */
export async function getApplicantForJob(
  jobId: string,
  applicationId: string,
): Promise<ApplicantDetail | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data: app, error: appError } = await supabase
      .from("applications")
      .select(
        "id, current_status, applied_at, cover_letter, answers, applicant_id",
      )
      .eq("id", applicationId)
      .eq("job_id", jobId)
      .maybeSingle();
    if (appError) throw appError;
    if (!app) return null;
    const r = app as Record<string, unknown>;
    const applicantId = String(r.applicant_id);

    const { data: prof, error: profileError } = await supabase
      .from("profiles_public")
      .select("full_name, headline, avatar_url, city, worker_verified")
      .eq("id", applicantId)
      .maybeSingle();
    if (profileError) throw profileError;
    const p = (prof ?? {}) as Record<string, unknown>;

    return {
      applicationId: String(r.id),
      applicantId,
      status: String(r.current_status ?? "submitted"),
      appliedAt: typeof r.applied_at === "string" ? r.applied_at : null,
      coverLetter: typeof r.cover_letter === "string" ? r.cover_letter : null,
      answers:
        r.answers && typeof r.answers === "object"
          ? (r.answers as Record<string, string>)
          : {},
      name: p.full_name ? String(p.full_name) : "—",
      headline: p.headline ? String(p.headline) : null,
      avatarUrl: p.avatar_url ? String(p.avatar_url) : null,
      city: p.city ? String(p.city) : null,
      workerVerified: p.worker_verified === true,
    };
  } catch (e) {
    console.error("getApplicantForJob failed", e);
    throw new Error("Applicant details unavailable", { cause: e });
  }
}
