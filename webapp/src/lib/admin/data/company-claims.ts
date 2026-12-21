import "server-only";

import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export const claimStatuses = {
  pending: "Kutilmoqda",
  approved: "Tasdiqlangan",
  rejected: "Rad etilgan",
  cancelled: "Bekor qilingan",
  superseded: "Boshqa ariza tasdiqlangan",
};

export type ClaimStatus = keyof typeof claimStatuses;
export const CLAIM_PAGE_SIZE = 50;

interface CompanyClaim {
  id: string;
  company_id: string;
  company_name: string;
  company_slug: string | null;
  applicant_id: string;
  applicant_name: string | null;
  position_title: string;
  contact: string;
  evidence: string;
  status: ClaimStatus;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
}

// Never cache private callback contacts or proof. The admin-only RPC checks
// the caller's JWT again and returns one page at a time.
export async function getCompanyClaims(status: ClaimStatus, page: number) {
  if (!isAdminUser(await getCurrentUser())) throw new Error("admin only");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_company_claims", {
    p_status: status,
    p_offset: (page - 1) * CLAIM_PAGE_SIZE,
  });
  // The admin error boundary offers a retry. A failed read must not look like
  // an empty queue or include data from the RPC in logs.
  if (error || !Array.isArray(data))
    throw new Error("company claims unavailable");
  return data as CompanyClaim[];
}
