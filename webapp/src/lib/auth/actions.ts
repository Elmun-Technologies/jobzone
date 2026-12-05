"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { safeNext } from "@/lib/auth/safe-next";
import { normalizeAppLocale, resolveSafeOrigin } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

export interface AuthFormState {
  error?: string;
}

function field(formData: FormData, name: string): string {
  return (formData.get(name) ?? "").toString().trim();
}

function getLocale(formData: FormData): "uz" | "ru" | "en" {
  return normalizeAppLocale(field(formData, "locale"));
}

function localePath(formData: FormData, path: string): string {
  return `/${getLocale(formData)}${path}`;
}

/** Email/password sign-in. On success redirects to `next` (or /account). */
export async function signInAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = field(formData, "email");
  const password = field(formData, "password");
  if (!email || !password) return { error: "missing" };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "invalid" };

  redirect(safeNext(field(formData, "next"), localePath(formData, "/account")));
}

/** Email/password sign-up with a chosen role (job_seeker | employer). */
export async function signUpAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = field(formData, "email");
  const password = field(formData, "password");
  const role =
    field(formData, "role") === "employer" ? "employer" : "job_seeker";
  const locale = getLocale(formData);
  const tosAccepted = field(formData, "tos") === "on";
  if (!tosAccepted) return { error: "tos" };
  if (!email || password.length < 6) return { error: "weak" };

  const next = safeNext(
    field(formData, "next"),
    localePath(formData, "/account"),
  );

  const h = await headers();
  const origin = resolveSafeOrigin(h);

  const supabase = await createClient();
  const nextMarked = withSignupMark(next);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { role, locale },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextMarked)}`,
    },
  });
  if (error)
    return { error: error.message.includes("already") ? "inUse" : "unknown" };

  if (data.session) redirect(nextMarked);

  const query = new URLSearchParams({ notice: "confirm", next: nextMarked });
  redirect(`${localePath(formData, "/sign-in")}?${query.toString()}`);
}

/**
 * Append `signup=1` to a same-origin path safely — used to mark the first
 * page a fresh signup lands on so the client-side PageEvent can fire the
 * funnel event. Preserves any pre-existing query without duplicating the
 * mark. Absolute URLs are refused (safeNext already forbids them).
 */
function withSignupMark(path: string): string {
  const [pathname, search = ""] = path.split("?");
  const params = new URLSearchParams(search);
  params.set("signup", "1");
  return `${pathname}?${params.toString()}`;
}

/** Sign out and return to the welcome/landing page. */
export async function signOutAction(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(localePath(formData, "/"));
}

export interface PasswordResetFormState extends AuthFormState {
  sent?: boolean;
}

/**
 * Start the password-recovery flow. Sends a magic-link email that lands on
 * `/auth/callback?type=recovery&next=/{locale}/reset-password`; the callback
 * mints a short-lived session and forwards to the reset form, where
 * `updatePasswordAction` finalises the new password.
 *
 * The response is intentionally opaque so the form cannot be used as an
 * account-enumeration oracle.
 */
export async function sendPasswordResetAction(
  _prev: PasswordResetFormState,
  formData: FormData,
): Promise<PasswordResetFormState> {
  const email = field(formData, "email");
  if (!email) return { error: "missing" };

  const h = await headers();
  const origin = resolveSafeOrigin(h);
  const localeReset = localePath(formData, "/reset-password");
  const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(localeReset)}`;

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  return { sent: true };
}

/**
 * Finalises the recovery flow. Requires the session minted by the recovery
 * link on `/auth/callback`.
 */
export async function updatePasswordAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const password = field(formData, "password");
  const confirm = field(formData, "confirm");
  if (password.length < 6) return { error: "weak" };
  if (password !== confirm) return { error: "mismatch" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "unknown" };

  redirect(localePath(formData, "/account"));
}

export interface DeleteAccountFormState extends AuthFormState {
  ok?: boolean;
}

/**
 * Self-service account deletion (Apple 5.1.1(v), Play Data Safety). Verifies
 * the caller's live session via `auth.getUser()`, then invokes the
 * `delete-account` Edge Function via `supabase.functions.invoke` (which
 * attaches both `apikey` and `Authorization: Bearer <token>`).
 */
export async function deleteAccountAction(
  _prev: DeleteAccountFormState,
  formData: FormData,
): Promise<DeleteAccountFormState> {
  const confirm = field(formData, "confirm");
  if (confirm.toUpperCase() !== "DELETE") return { error: "confirm" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "no_session" };

  const reason = field(formData, "reason").slice(0, 500);

  try {
    const { data, error } = await supabase.functions.invoke<{ ok?: boolean }>(
      "delete-account",
      { body: { reason } },
    );
    if (error || data?.ok === false) return { error: "unknown" };
  } catch {
    return { error: "unknown" };
  }

  await supabase.auth.signOut();
  redirect(localePath(formData, "/"));
}
