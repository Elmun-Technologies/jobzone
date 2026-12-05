import { NextResponse, type NextRequest } from "next/server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import { hasSupabase } from "@/lib/data/supabase-env";
import { isUnsubscribeToken, parseScope } from "@/lib/email-scopes";

const SUPPORTED_LOCALES = new Set(["uz", "ru", "en"]);

/**
 * One-click unsubscribe (RFC 8058). Every marketing/alert email carries
 *
 *   List-Unsubscribe: <https://…/api/unsubscribe?token=…&scope=…>, <page URL>
 *   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *
 * and Gmail/Yahoo POST here when the reader taps their client's own
 * "unsubscribe" affordance — no page, no session, no confirmation step. Having
 * this actually work is a bulk-sender requirement at both providers; failing it
 * is how a sending domain ends up in spam.
 *
 * The token (a uuid minted per profile in migration 0084) is the entire
 * authorization, and the RPC behind it can do exactly one thing: switch that
 * profile's email categories off. GET is a courtesy redirect to the human page
 * — mail scanners follow links, so a GET must never change anything.
 *
 * Lives outside the [locale] tree and is excluded from the proxy matcher.
 */
export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = (searchParams.get("token") ?? "").trim();
  const scope = parseScope(searchParams.get("scope"));

  if (!isUnsubscribeToken(token)) {
    return new NextResponse("invalid token", { status: 400 });
  }
  if (!hasSupabase()) {
    return new NextResponse("unavailable", { status: 503 });
  }

  try {
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { error } = await supabase.rpc("set_email_pref_by_token", {
      p_token: token,
      p_scope: scope,
      p_enabled: false,
    });
    if (error) {
      // Unknown/revoked token (P0002) returns 200 so mail clients don't retry
      // forever on deleted accounts. Transient backend failures return 503 so
      // RFC 8058 mailers know the opt-out was NOT persisted yet.
      if (error.code !== "P0002") {
        console.error("one-click unsubscribe failed", error.message);
        return new NextResponse("unavailable", { status: 503 });
      }
    }
  } catch (e) {
    console.error("one-click unsubscribe threw", e);
    return new NextResponse("unavailable", { status: 503 });
  }

  return new NextResponse("unsubscribed", { status: 200 });
}

/** A click on the link (rather than the client's button) lands on the page. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token = (searchParams.get("token") ?? "").trim();
  const scope = parseScope(searchParams.get("scope"));
  const rawLocale = (searchParams.get("locale") ?? "").trim().toLowerCase();
  const locale = SUPPORTED_LOCALES.has(rawLocale) ? rawLocale : "uz";
  const query = new URLSearchParams({ scope });
  if (isUnsubscribeToken(token)) query.set("token", token);
  return NextResponse.redirect(
    new URL(`/${locale}/unsubscribe?${query.toString()}`, origin),
  );
}
