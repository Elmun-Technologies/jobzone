import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import {
  DEFAULT_EMAIL_PREFS,
  type EmailPrefs,
  toEmailPrefs,
} from "@/lib/email-scopes";
import { createClient } from "@/lib/supabase/server";

import { hasSupabase } from "./supabase-env";

export interface NotificationPrefs extends EmailPrefs {
  push_messages: boolean;
  push_application: boolean;
  push_job_match: boolean;
  push_reviews: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  ...DEFAULT_EMAIL_PREFS,
  push_messages: true,
  push_application: true,
  push_job_match: true,
  push_reviews: true,
};

export type TokenEmailPrefsLookup =
  | { status: "ok"; prefs: EmailPrefs }
  | { status: "invalid" }
  | { status: "unavailable" };

const COLUMNS =
  "push_messages, push_application, push_job_match, push_reviews, " +
  "email_messages, email_application, email_job_match, email_reviews, email_marketing";

/**
 * The signed-in user's notification preferences. The row is provisioned at
 * signup (handle_new_user), so a genuinely missing row (`!error && !data`)
 * falls back to column defaults. Query/network failures MUST throw rather than
 * returning defaults — otherwise `/account/settings` renders every default
 * switch ON and a subsequent Save overwrites the user's real opt-outs.
 */
export async function getNotificationPrefs(): Promise<NotificationPrefs> {
  if (!hasSupabase()) return DEFAULT_NOTIFICATION_PREFS;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!user) return DEFAULT_NOTIFICATION_PREFS;

    const { data, error } = await supabase
      .from("notification_settings")
      .select(COLUMNS)
      .eq("profile_id", user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return DEFAULT_NOTIFICATION_PREFS;

    // The generated select-string typing can't narrow a runtime column list,
    // so read the row structurally (each field is defaulted below anyway).
    const row = data as unknown as Record<string, unknown>;
    const bool = (key: keyof NotificationPrefs): boolean =>
      typeof row[key] === "boolean"
        ? (row[key] as boolean)
        : DEFAULT_NOTIFICATION_PREFS[key];
    return {
      ...toEmailPrefs(row),
      push_messages: bool("push_messages"),
      push_application: bool("push_application"),
      push_job_match: bool("push_job_match"),
      push_reviews: bool("push_reviews"),
    };
  } catch (e) {
    console.error("getNotificationPrefs failed", e);
    throw new Error("Notification preferences unavailable", { cause: e });
  }
}

/**
 * Distinguishes three outcomes for an emailed unsubscribe token:
 *  - `ok`: valid token, current switches loaded;
 *  - `invalid`: RPC succeeded and returned null (unknown/revoked token);
 *  - `unavailable`: transient backend failure — keep the form actionable so
 *    the user can still submit once connectivity recovers.
 */
export async function lookupEmailPrefsByToken(
  token: string,
): Promise<TokenEmailPrefsLookup> {
  if (!hasSupabase()) return { status: "unavailable" };
  try {
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await supabase.rpc("email_prefs_by_token", {
      p_token: token,
    });
    if (error) {
      console.error("lookupEmailPrefsByToken failed", error.message);
      return { status: "unavailable" };
    }
    if (!data) return { status: "invalid" };
    return { status: "ok", prefs: toEmailPrefs(data) };
  } catch (e) {
    console.error("lookupEmailPrefsByToken failed", e);
    return { status: "unavailable" };
  }
}

export async function getEmailPrefsByToken(
  token: string,
): Promise<EmailPrefs | null> {
  const res = await lookupEmailPrefsByToken(token);
  return res.status === "ok" ? res.prefs : null;
}
