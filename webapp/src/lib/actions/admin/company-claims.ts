"use server";

import { revalidatePath, updateTag } from "next/cache";

import { adminStrings } from "@/lib/admin/strings";
import { isAdminUser } from "@/lib/auth/admin-role";
import { getCurrentUser } from "@/lib/auth/user";
import { validId } from "@/lib/data/company-claims";
import { createClient } from "@/lib/supabase/server";

const errors = new Map([
  ["forbidden", "Qaror chiqarish uchun administrator huquqi kerak."],
  [
    "self_review",
    "Oʻz arizangizni boshqa administrator koʻrib chiqishi kerak.",
  ],
  ["invalid_review", "Qaror uchun 5–1000 belgidan iborat izoh yozing."],
  ["claim_not_pending", "Ariza endi navbatda yoʻq. Roʻyxatni yangilang."],
  ["already_employer", "Arizachi allaqachon kompaniya boshqaradi."],
  [
    "company_unavailable",
    "Kompaniya endi oʻtkazish uchun mavjud emas. Roʻyxatni yangilang.",
  ],
]);

type ReviewResult =
  { ok: true } | { ok: false; error: string; stale?: boolean };

export async function reviewCompanyClaim(
  claimId: string,
  approve: boolean,
  note: string,
): Promise<ReviewResult> {
  if (
    !validId(claimId) ||
    typeof approve !== "boolean" ||
    typeof note !== "string"
  )
    return { ok: false, error: "Ariza yoki qaror notoʻgʻri." };
  const trimmed = note.trim();
  const length = [...trimmed].length;
  if (length < 5 || length > 1000) {
    return { ok: false, error: errors.get("invalid_review")! };
  }

  if (!isAdminUser(await getCurrentUser())) {
    return { ok: false, error: errors.get("forbidden")! };
  }

  try {
    const supabase = await createClient();
    // The database resolves the applicant from the locked request, checks
    // self-review and records the current administrator as reviewer.
    const { error } = await supabase.rpc("review_company_claim", {
      p_claim_id: claimId,
      p_approve: approve,
      p_note: trimmed,
    });
    if (error) {
      return {
        ok: false,
        error: errors.get(error.message) ?? adminStrings.actionFailed,
        stale: error.message === "claim_not_pending",
      };
    }
  } catch {
    return { ok: false, error: adminStrings.actionFailed };
  }

  revalidatePath("/[locale]/admin/company-claims", "page");
  revalidatePath("/[locale]/admin/audit", "page");
  if (approve) {
    updateTag("companies");
    updateTag("jobs");
    revalidatePath("/[locale]/admin/companies", "page");
    revalidatePath("/[locale]/admin/users", "page");
  }
  return { ok: true };
}
