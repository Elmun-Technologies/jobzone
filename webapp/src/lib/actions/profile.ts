"use server";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { routing, type Locale } from "@/i18n/routing";
import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";
import { toE164 } from "@/lib/uz-phone";

export interface ProfileFormState {
  error?: string;
}

function field(formData: FormData, name: string): string {
  return (formData.get(name) ?? "").toString().trim();
}
function optional(
  formData: FormData,
  name: string,
  maxLen: number,
): string | null {
  const val = field(formData, name);
  if (!val) return null;
  return val.slice(0, maxLen);
}
function normalizeProfilePhone(raw: string | null): string | null {
  if (!raw) return null;
  const uz = toE164(raw);
  if (uz) return uz;
  return raw.slice(0, 32);
}
function safeLocale(raw: string): Locale {
  return routing.locales.includes(raw as Locale)
    ? (raw as Locale)
    : routing.defaultLocale;
}

/** Updates the signed-in user's own profile (RLS: update own). */
export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const locale = safeLocale(field(formData, "locale"));
  if (!hasSupabase()) return { error: "unknown" };

  let signedOut = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    // No session is a guest, not a failure: getUser() reports it as
    // AuthSessionMissingError, which used to error out a signed-out visitor
    // (the résumé wizard rendered the error page instead of the form).
    if (authError && !isAuthSessionMissingError(authError))
      return { error: "unknown" };
    if (!user) {
      signedOut = true;
    } else {
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: optional(formData, "fullName", 120),
          headline: optional(formData, "headline", 160),
          bio: optional(formData, "bio", 2000),
          phone: normalizeProfilePhone(optional(formData, "phone", 32)),
          city: optional(formData, "city", 100),
          country: optional(formData, "country", 100),
        })
        .eq("id", user.id);
      if (error) return { error: "unknown" };

      revalidatePath(`/${locale}/account`);
      revalidatePath(`/${locale}/account/profile`);
    }
  } catch (e) {
    console.error("updateProfile failed:", e);
    return { error: "unknown" };
  }

  if (signedOut) {
    redirect(`/${locale}/sign-in`);
  }
  redirect(`/${locale}/account`);
}

/**
 * Mirrors the reader's chosen language into `profiles.preferred_locale`.
 *
 * The URL prefix and the next-intl cookie only tell *this browser*. Everything
 * the backend sends outward — Telegram messages, FCM push — is composed
 * server-side, where neither is visible, so without this the column keeps its
 * 0001 default of 'en' for every account and those messages go out in a
 * language most recipients do not read.
 *
 * Best-effort by design: a guest has no row to write, and switching language
 * must never fail or block on it.
 */
export async function setPreferredLocale(locale: string): Promise<void> {
  if (!routing.locales.includes(locale as Locale)) return;
  if (!hasSupabase()) return;
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) return;
    await supabase
      .from("profiles")
      .update({ preferred_locale: locale })
      .eq("id", user.id);
  } catch (e) {
    console.error("setPreferredLocale failed", e);
  }
}

/**
 * Points the signed-in user's profile at a picture they just uploaded.
 *
 * The upload itself happens in the browser (see AvatarUpload) — Storage already
 * authorizes it by `auth.uid()` path prefix. This only writes the resulting
 * public URL, and re-checks both the session and the `<uid>/` path prefix
 * rather than trusting the caller.
 */
export async function saveAvatarUrl(url: string): Promise<{ ok: boolean }> {
  if (!hasSupabase()) return { ok: false };
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (
    !base ||
    typeof url !== "string" ||
    url.length > 512 ||
    url.includes("..")
  ) {
    return { ok: false };
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) return { ok: false };
    const expectedPrefix = `${base}/storage/v1/object/public/avatars/${user.id}/`;
    if (
      !url.startsWith(expectedPrefix) ||
      url.length <= expectedPrefix.length
    ) {
      return { ok: false };
    }
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: url })
      .eq("id", user.id);
    if (error) return { ok: false };
    for (const loc of routing.locales) {
      revalidatePath(`/${loc}/account`);
      revalidatePath(`/${loc}/account/profile`);
    }
    return { ok: true };
  } catch (e) {
    console.error("saveAvatarUrl failed:", e);
    return { ok: false };
  }
}
