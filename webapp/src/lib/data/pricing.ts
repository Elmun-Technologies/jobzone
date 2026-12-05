import "server-only";

import { unstable_cache } from "next/cache";

import { createPublicClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

const _getJobPostPrice = unstable_cache(
  async (): Promise<number> => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("promotion_products")
      .select("price_uzs")
      .eq("code", "job_post")
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw error;
    const price = Number(
      (data as { price_uzs?: unknown } | null)?.price_uzs ?? 0,
    );
    return Number.isFinite(price) && price > 0 ? price : 0;
  },
  ["job-post-price"],
  { tags: ["pricing"], revalidate: 300 },
);

/**
 * Price (UZS) to publish a vacancy beyond the employer's free first one.
 * Lives in `promotion_products` (catalog, not app code) like boost prices.
 * Cached via the cookieless public client under tag `"pricing"` so admin price
 * updates (`updateTag("pricing")`) flush it immediately.
 */
export async function getJobPostPrice(): Promise<number> {
  if (!hasSupabase()) return 0;
  try {
    return await _getJobPostPrice();
  } catch (e) {
    console.error("getJobPostPrice failed", e);
    return 0;
  }
}
