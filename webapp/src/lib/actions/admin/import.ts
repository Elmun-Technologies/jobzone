"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KINDS = new Set(["telegram", "rss", "web"]);

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/import`;
}

async function runAdminRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
): Promise<void> {
  if (!hasSupabase()) {
    revalidatePath(backTo);
    return;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
}

function idOrBack(formData: FormData, backTo: string): string {
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  return id;
}

export async function upsertImportSource(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const kind = field(formData, "kind");
  const handle = field(formData, "handle");
  const categoryId = field(formData, "categoryId");
  const interval = Number(field(formData, "interval") || 30);
  if (
    !KINDS.has(kind) ||
    !handle ||
    handle.length > 500 ||
    (categoryId && !UUID_RE.test(categoryId)) ||
    !Number.isFinite(interval)
  ) {
    redirect(`${backTo}?notice=err`);
  }
  // The database normalises and validates the handle (0107).
  await runAdminRpc(
    "admin_upsert_import_source",
    {
      p_id: null,
      p_kind: kind,
      p_handle: handle,
      p_title: field(formData, "title").slice(0, 120) || null,
      p_default_region: field(formData, "region").slice(0, 100) || null,
      p_default_category_id: categoryId || null,
      p_auto_publish: field(formData, "autoPublish") === "1",
      p_is_active: true,
      p_interval_minutes: Math.round(interval),
    },
    backTo,
  );
}

export async function setImportSourceActive(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = idOrBack(formData, backTo);
  await runAdminRpc(
    "admin_set_import_source_active",
    { p_id: id, p_active: field(formData, "active") === "1" },
    backTo,
  );
}

export async function setImportSourceAutoPublish(
  formData: FormData,
): Promise<void> {
  const backTo = backPath(formData);
  const id = idOrBack(formData, backTo);
  await runAdminRpc(
    "admin_set_import_source_auto_publish",
    { p_id: id, p_auto: field(formData, "auto") === "1" },
    backTo,
  );
}

export async function deleteImportSource(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = idOrBack(formData, backTo);
  await runAdminRpc("admin_delete_import_source", { p_id: id }, backTo);
}

export async function publishImportedJob(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = idOrBack(formData, backTo);
  await runAdminRpc("admin_publish_imported_job", { p_job_id: id }, backTo);
}

export async function rejectImportedJob(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = idOrBack(formData, backTo);
  await runAdminRpc("admin_reject_imported_job", { p_job_id: id }, backTo);
}
