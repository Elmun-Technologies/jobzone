import "server-only";

import { cache } from "react";

import { isPlanCode, isPromoShape } from "@/lib/subscriptions";
import { createClient } from "@/lib/supabase/server";
import { hasSupabase } from "./supabase-env";

export type PlanOffer = {
  planCode: string;
  code: string;
  percentOff: number;
  listPrice: number;
  amount: number;
  validUntil: string;
};

// PostgREST can represent a numeric column as either a number or a string.
function integer(value: unknown) {
  const n =
    typeof value === "string" && /^\d+(?:\.0+)?$/.test(value)
      ? Number(value)
      : value;
  return typeof n === "number" && Number.isSafeInteger(n) ? n : 0;
}

function offerFrom(row: unknown, now: number): PlanOffer | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const { plan_code: planCode, code, valid_until: validUntil } = r;
  const percentOff = integer(r.percent_off);
  const listPrice = integer(r.list_price);
  const amount = integer(r.amount);
  if (
    typeof planCode !== "string" ||
    !isPlanCode(planCode) ||
    typeof code !== "string" ||
    !isPromoShape(code) ||
    typeof validUntil !== "string" ||
    !(Date.parse(validUntil) > now) ||
    percentOff < 1 ||
    percentOff > 99 ||
    amount < 1 ||
    amount >= listPrice ||
    amount !== Math.max(1, Math.round((listPrice * (100 - percentOff)) / 100))
  )
    return null;
  return { planCode, code, percentOff, listPrice, amount, validUntil };
}

/** Eligibility depends on the visitor's paid orders. React.cache only
 * deduplicates reads within this request. Never cache these across users. */
export const getPlanOffers = cache(async (): Promise<PlanOffer[]> => {
  if (!hasSupabase()) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("public_plan_offers");
    if (error || !Array.isArray(data)) return [];
    const now = Date.now();
    return data
      .map((row) => offerFrom(row, now))
      .filter((offer) => offer !== null);
  } catch {
    // Unavailable offers (including an older database) do not hide the plans.
    return [];
  }
});
