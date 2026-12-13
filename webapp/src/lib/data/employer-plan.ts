import "server-only";

import type { ApplicantFacet } from "@/lib/applicant-filters";
import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

/** A monthly allowance: quota null = no limit. */
export interface Allowance {
  used: number;
  quota: number | null;
}

export interface EmployerQuota {
  contacts: Allowance;
  invites: Allowance;
}

const NONE: Allowance = { used: 0, quota: null };

/** This month's cold contacts and invites (0117 `my_employer_quota()`). */
export async function getEmployerQuota(): Promise<EmployerQuota> {
  if (!hasSupabase()) return { contacts: NONE, invites: NONE };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_employer_quota");
    if (error) throw error;
    const rows = (data ?? []) as Record<string, unknown>[];
    const read = (key: string): Allowance => {
      const r = rows.find((x) => x.key === key);
      if (!r) return NONE;
      return {
        used: Number(r.used ?? 0),
        quota: typeof r.quota === "number" ? r.quota : null,
      };
    };
    return {
      contacts: read("candidate_contacts"),
      invites: read("candidate_invites"),
    };
  } catch (e) {
    console.error("getEmployerQuota failed", e);
    return { contacts: NONE, invites: NONE };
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
