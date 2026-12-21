"use server";

import { getCurrentUser } from "@/lib/auth/user";
import {
  claimError,
  findClaimCompanies,
  validId,
} from "@/lib/data/company-claims";
import { createClient } from "@/lib/supabase/server";

export async function lookupClaimCompanies(
  input: { name: string } | { id: string },
) {
  if (!input || typeof input !== "object") return null;
  if (
    "id" in input
      ? !validId(input.id)
      : typeof input.name !== "string" || !input.name.trim()
  )
    return null;
  if (!(await getCurrentUser())) return null;
  return findClaimCompanies(await createClient(), input);
}

export async function requestCompanyClaim(data: FormData) {
  if (!(await getCurrentUser())) return "signedOut";
  const field = (key: string) => {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const id = field("companyId");
  const position = field("position");
  const contact = field("contact");
  const evidence = field("evidence");
  if (
    !validId(id) ||
    position.length < 2 ||
    position.length > 100 ||
    contact.length < 5 ||
    contact.length > 160 ||
    evidence.length < 10 ||
    evidence.length > 1500
  )
    return "invalid";

  // The RPC gets the applicant from auth.uid(). Only an admin review can
  // grant ownership. Never echo or log private evidence on errors.
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_company_claim", {
    p_company_id: id,
    p_position: position,
    p_contact: contact,
    p_evidence: evidence,
  });
  return error ? claimError(error.message) : null;
}

export async function cancelCompanyClaim(id: string) {
  if (!validId(id)) return "invalid";
  if (!(await getCurrentUser())) return "signedOut";
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_company_claim", {
    p_claim_id: id,
  });
  return error ? claimError(error.message) : null;
}
