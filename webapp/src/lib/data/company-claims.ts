import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

export interface ClaimCompany {
  id: string;
  name: string;
  headquarters: string | null;
  website: string | null;
  claimable: boolean;
  exact_match: boolean;
}

export interface MyClaim {
  id: string;
  company_id: string;
  company_name: string;
  status: "pending" | "approved" | "rejected" | "cancelled" | "superseded";
  reason: string | null;
}

export const validId = (id: unknown): id is string =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);

/** Keep name matching in Postgres so every client uses the same normalization.
 * A null result indicates an unavailable lookup, distinct from zero matches. */
export async function findClaimCompanies(
  client: Client,
  input: { name: string } | { id: string },
): Promise<ClaimCompany[] | null> {
  const { data, error } = await client.rpc(
    "find_claim_companies",
    "id" in input ? { p_company_id: input.id } : { p_name: input.name },
  );
  return error || !Array.isArray(data) ? null : data;
}

export function claimError(message: string) {
  switch (message) {
    case "company_claim_required":
      return "required";
    case "company_already_owned":
      return "owned";
    case "company_unavailable":
      return "unavailable";
    case "claim_pending":
      return "alreadyPending";
    case "already_employer":
      return "alreadyEmployer";
    case "claim_not_pending":
      return "reviewed";
    case "invalid_claim":
      return "invalid";
    default:
      return "failed";
  }
}
