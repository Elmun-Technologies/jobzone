"use server";

import { revalidatePath, updateTag } from "next/cache";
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

function backPath(formData: FormData, page: string): string {
  return `/${getLocale(formData)}/admin/${page}`;
}

async function runAdminRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
  tagsToExpire: readonly string[] = [],
): Promise<void> {
  if (!hasSupabase()) {
    for (const tag of tagsToExpire) updateTag(tag);
    revalidatePath(backTo);
    return;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  for (const tag of tagsToExpire) updateTag(tag);
  revalidatePath(backTo);
}

export async function setJobBlocked(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "jobs");
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  await runAdminRpc(
    "admin_set_job_blocked",
    {
      p_job: id,
      p_blocked: field(formData, "blocked") === "1",
      p_reason: field(formData, "reason").slice(0, 500) || null,
    },
    backTo,
    ["jobs"],
  );
}

export async function setCompanyBlocked(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "companies");
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  await runAdminRpc(
    "admin_set_company_blocked",
    {
      p_company: id,
      p_blocked: field(formData, "blocked") === "1",
      p_reason: field(formData, "reason").slice(0, 500) || null,
    },
    backTo,
    ["companies", "jobs", "reviews"],
  );
}

/**
 * Suspends or unsuspends a user account by applying a Supabase Auth ban FIRST
 * (`ban_duration`) and then writing `profiles.suspended_*` + audit log via
 * `admin_set_profile_suspended`.
 *
 * SECURITY: Always verify that the caller is an authenticated admin BEFORE
 * calling the service-role `createAdminClient()` Auth Admin API, and forbid
 * admins from suspending their own account (`caller.id === id`).
 */
export async function setProfileSuspended(formData: FormData): Promise<void> {
  const locale = getLocale(formData);
  const backTo = backPath(formData, "users");
  const id = field(formData, "id");
  const suspended = field(formData, "suspended") === "1";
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
  if (suspended && caller.id === id) {
    redirect(`${backTo}?notice=err`);
  }

  const admin = createAdminClient();
  if (!admin) {
    console.error("setProfileSuspended: no service-role client configured");
    redirect(`${backTo}?notice=authkey`);
  }
  try {
    const { error: banErr } = await admin.auth.admin.updateUserById(id, {
      ban_duration: suspended ? "87600h" : "none",
    });
    if (banErr) throw banErr;
  } catch (e) {
    console.error("setProfileSuspended: auth ban update failed", e);
    redirect(`${backTo}?notice=authkey`);
  }

  const { error } = await supabase.rpc("admin_set_profile_suspended", {
    p_profile: id,
    p_suspended: suspended,
    p_reason: field(formData, "reason").slice(0, 500) || null,
  });
  if (error) {
    console.error("admin_set_profile_suspended failed", error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
}

const COMPANY_VERIFY_METHODS = new Set(["legal_entity", "licensed_agency"]);

export async function verifyCompany(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "companies");
  const id = field(formData, "id");
  const method = field(formData, "method");
  if (!UUID_RE.test(id) || !COMPANY_VERIFY_METHODS.has(method)) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_set_company_verification",
    { p_company: id, p_method: method },
    backTo,
    ["companies", "jobs"],
  );
}

export async function unverifyCompany(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "companies");
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  await runAdminRpc(
    "admin_unset_company_verification",
    { p_company: id, p_reason: field(formData, "reason").slice(0, 500) || null },
    backTo,
    ["companies", "jobs"],
  );
}

const WORKER_VERIFY_METHODS = new Set(["id_document", "manual"]);

export async function verifyWorker(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "users");
  const id = field(formData, "id");
  const method = field(formData, "method");
  if (!UUID_RE.test(id) || !WORKER_VERIFY_METHODS.has(method)) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    "admin_set_worker_verification",
    { p_profile: id, p_method: method },
    backTo,
  );
}

export async function unverifyWorker(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "users");
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  await runAdminRpc(
    "admin_unset_worker_verification",
    { p_profile: id, p_reason: field(formData, "reason").slice(0, 500) || null },
    backTo,
  );
}

export async function setReviewHidden(formData: FormData): Promise<void> {
  const backTo = backPath(formData, "reviews");
  const id = field(formData, "id");
  const kind = field(formData, "kind");
  if (!UUID_RE.test(id) || (kind !== "company" && kind !== "worker")) {
    redirect(`${backTo}?notice=err`);
  }
  await runAdminRpc(
    kind === "company"
      ? "admin_set_company_review_hidden"
      : "admin_set_worker_review_hidden",
    {
      p_review: id,
      p_hidden: field(formData, "hidden") === "1",
      p_reason: field(formData, "reason").slice(0, 500) || null,
    },
    backTo,
    kind === "company" ? ["reviews", "companies"] : [],
  );
}
