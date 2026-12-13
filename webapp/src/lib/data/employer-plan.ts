import "server-only";

import type { ApplicantFacet } from "@/lib/applicant-filters";
import {
  readEmployerAnalytics,
  type EmployerAnalytics,
} from "@/lib/employer-analytics";
import type { RecommendedCandidate } from "@/lib/data/employer-applicants";
import { createClient, createPublicClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

/** A monthly allowance: quota null = no limit. */
export interface Allowance {
  used: number;
  quota: number | null;
}

export interface EmployerQuota {
  contacts: Allowance;
  invites: Allowance;
  /** Brend highlights this month (0118); quota 0 = the plan has none. */
  brand: Allowance;
}

const NONE: Allowance = { used: 0, quota: null };
const ZERO: Allowance = { used: 0, quota: 0 };

/** This month's cold contacts and invites (0117 `my_employer_quota()`). */
export async function getEmployerQuota(): Promise<EmployerQuota> {
  if (!hasSupabase()) return { contacts: NONE, invites: NONE, brand: ZERO };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_employer_quota");
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const read = (key: string, missing = NONE): Allowance => {
      const r = rows.find((x) => x.key === key);
      if (!r) return missing;
      return {
        used: Number(r.used ?? 0),
        quota: typeof r.quota === "number" ? r.quota : null,
      };
    };
    return {
      contacts: read("candidate_contacts"),
      invites: read("candidate_invites"),
      brand: read("brand_listings", ZERO),
    };
  } catch (e) {
    console.error("getEmployerQuota failed", e);
    return { contacts: NONE, invites: NONE, brand: ZERO };
  }
}

/**
 * The facets behind the applicant filters, keyed by application id, or null
 * when the plan does not include them (or they cannot be read): the page then
 * shows the plain list and the locked filters.
 */
export async function getApplicantFacets(
  jobId: string,
): Promise<Map<string, ApplicantFacet> | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("job_applicant_facets", {
      p_job_id: jobId,
    });
    if (error) {
      if (!error.message.includes("entitlement_required")) {
        console.error("getApplicantFacets failed", error.message);
      }
      return null;
    }
    const out = new Map<string, ApplicantFacet>();
    for (const r of (data ?? []) as Record<string, unknown>[]) {
      const id = String(r.application_id ?? "");
      out.set(id, {
        applicationId: id,
        workerVerified: r.worker_verified === true,
        experienceCount: Number(r.experience_count ?? 0),
        experienceLevel:
          typeof r.experience_level === "string" ? r.experience_level : null,
        certificateCount: Number(r.certificate_count ?? 0),
        screeningScore:
          typeof r.screening_score === "number" ? r.screening_score : null,
      });
    }
    return out;
  } catch (e) {
    console.error("getApplicantFacets failed", e);
    return null;
  }
}

function isEntitlementError(error: { message?: string } | null): boolean {
  return !!error?.message?.includes("entitlement_required");
}

/**
 * The plan's shortlist for a job (0118): vetted (experienced, strong match)
 * or, with `verified`, only checked workers. Null when the plan does not
 * include it.
 */
export async function getShortlist(
  jobId: string,
  verified: boolean,
): Promise<RecommendedCandidate[] | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("shortlist_candidates", {
      p_job_id: jobId,
      p_verified: verified,
    });
    if (error) {
      if (!isEntitlementError(error)) {
        console.error("getShortlist failed", error.message);
      }
      return null;
    }
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      name: r.full_name ? String(r.full_name) : "—",
      headline: r.headline ? String(r.headline) : null,
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      city: r.city ? String(r.city) : null,
      workerVerified: r.worker_verified === true,
      score: typeof r.score === "number" ? r.score : 0,
      sameCity: r.same_city === true,
      roleMatch: r.role_match === true,
      skillsMatched:
        typeof r.skills_matched === "number" ? r.skills_matched : 0,
    }));
  } catch (e) {
    console.error("getShortlist failed", e);
    return null;
  }
}

/** The caller's vacancy analytics (0118), or null without `analytics`. */
export async function getEmployerAnalytics(
  days: number,
): Promise<EmployerAnalytics | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("employer_analytics", {
      p_days: days,
    });
    if (error) {
      if (!isEntitlementError(error)) {
        console.error("getEmployerAnalytics failed", error.message);
      }
      return null;
    }
    return readEmployerAnalytics(data);
  } catch (e) {
    console.error("getEmployerAnalytics failed", e);
    return null;
  }
}

/** Whether a company carries the «Premium ish beruvchi» badge (0118). */
export async function isPremiumEmployer(companyId: string): Promise<boolean> {
  if (!hasSupabase()) return false;
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase.rpc("is_premium_employer", {
      p_company_id: companyId,
    });
    if (error) return false;
    return data === true;
  } catch {
    return false;
  }
}
