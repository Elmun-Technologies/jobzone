import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { hasSupabase } from "./supabase-env";

function anonClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

/** A site-wide announcement/maintenance banner (0057 `site_banner` setting). */
export interface SiteBanner {
  enabled: boolean;
  message: string;
  tone: "info" | "warning";
}

/**
 * Reads the announcement banner for the public site. Uses a cookie-free anon
 * client on purpose: platform_settings is world-readable, so this avoids the
 * `cookies()` call that would force every page (incl. the static SEO surfaces
 * that share the root layout) into dynamic rendering. Resilient — returns null
 * on offline / error / disabled so the layout simply renders nothing.
 */
export async function getSiteBanner(): Promise<SiteBanner | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = anonClient();
    const { data } = await supabase
      .from("platform_settings")
      .select("value")
      .eq("key", "site_banner")
      .maybeSingle();
    const v = (data as { value?: Record<string, unknown> } | null)?.value;
    if (!v || v.enabled !== true) return null;
    const message = typeof v.message === "string" ? v.message.trim() : "";
    if (!message) return null;
    return {
      enabled: true,
      message,
      tone: v.tone === "warning" ? "warning" : "info",
    };
  } catch (e) {
    console.error("getSiteBanner failed", e);
    return null;
  }
}

/**
 * Whether publishing a 2nd+ vacancy needs a paid listing tier (0100
 * `listing_payment` setting, read through `listing_payment_required()` — the
 * same function the publish guard uses, so the client and the database never
 * disagree). Posting is free by default.
 *
 * A database that predates 0100 has no such function and still enforces the
 * paid rule, so any error answers `true`: the employer is then routed to the
 * checkout exactly as before, instead of hitting a bare `payment_required`.
 */
export async function isListingPaymentRequired(): Promise<boolean> {
  if (!hasSupabase()) return false;
  try {
    const { data, error } = await anonClient().rpc("listing_payment_required");
    if (error) return true;
    return data === true;
  } catch (e) {
    console.error("isListingPaymentRequired failed", e);
    return true;
  }
}
