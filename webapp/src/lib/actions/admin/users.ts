"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/user";
import { isAdminUser } from "@/lib/auth/admin-role";
import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function getLocale(formData: FormData): "uz" | "ru" | "en" {
  return normalizeAppLocale(field(formData, "locale"));
}

function backPath(formData: FormData): string {
  return `/${getLocale(formData)}/admin/users`;
}

/**
 * Grants/revokes the JWT `app_metadata.role = 'admin'` claim that gates the
 * whole panel (`is_admin()` in SQL, `isAdminUser()` in TS), then syncs the
 * `profiles.is_admin` UI mirror and audit log via `admin_set_profile_admin`.
 *
 * SECURITY: Always verify that the caller is an authenticated admin BEFORE
 * touching the service-role `createAdminClient()` Auth Admin API, and forbid
 * admins from revoking their own admin role (`caller.id === id`).
 */
export async function setProfileAdmin(formData: FormData): Promise<void> {
  const locale = getLocale(formData);
  const backTo = backPath(formData);
  const id = field(formData, "id");
  const makeAdmin = field(formData, "isAdmin") === "1";
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);

  if (!hasSupabase()) {
    revalidatePath(backTo);
    return;
  }

  const supabase = await createClient();
  const caller = await getCurrentUser();
  if (!caller || !isAdminUser(caller)) {
    redirect(`/${locale}`);
  }
  if (!makeAdmin && caller.id === id) {
    redirect(`${backTo}?notice=err`);
  }

  const admin = createAdminClient();
  if (!admin) {
    console.error("setProfileAdmin: no service-role client configured");
    redirect(`${backTo}?notice=authkey`);
  }

  try {
    const { data: existing, error: getErr } =
      await admin.auth.admin.getUserById(id);
    if (getErr || !existing?.user) throw getErr ?? new Error("user not found");
    const nextAppMetadata: Record<string, unknown> = {
      ...existing.user.app_metadata,
    };
    if (makeAdmin) {
      nextAppMetadata.role = "admin";
    } else if (nextAppMetadata.role === "admin") {
      // Auth merges metadata: omission preserves a claim; null removes it.
      nextAppMetadata.role = null;
    }
    const { error: updErr } = await admin.auth.admin.updateUserById(id, {
      app_metadata: nextAppMetadata,
    });
    if (updErr) throw updErr;
  } catch (e) {
    console.error("setProfileAdmin: auth claim update failed", e);
    redirect(`${backTo}?notice=authkey`);
  }

  const { error } = await supabase.rpc("admin_set_profile_admin", {
    p_profile: id,
    p_is_admin: makeAdmin,
  });
  if (error) {
    console.error("admin_set_profile_admin failed", error);
    redirect(`${backTo}?notice=err`);
  }

  revalidatePath(backTo);
}
