"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { parseImportSourceLines } from "@/lib/admin/import-sources";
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
  // The database normalises and validates the handle (0110).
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

/** How many sources one paste may add: a list is a few hundred at most. */
const MAX_BULK_SOURCES = 300;

/**
 * Adds every channel or link in a pasted list, one per line. What a line is
 * (a channel, a feed, a listing page) is read from the line itself; region,
 * category, interval and the publish setting apply to all of them. A source
 * that is already listed is left as it is.
 */
export async function addImportSources(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const categoryId = field(formData, "categoryId");
  const interval = Number(field(formData, "interval") || 30);
  const raw = formData.get("lines");
  const { sources, invalid } = parseImportSourceLines(
    typeof raw === "string" ? raw.slice(0, 100_000) : "",
  );
  if (
    (sources.length === 0 && invalid.length === 0) ||
    (categoryId && !UUID_RE.test(categoryId)) ||
    !Number.isFinite(interval)
  ) {
    redirect(`${backTo}?notice=err`);
  }
  if (!hasSupabase()) {
    revalidatePath(backTo);
    return;
  }

  const supabase = await createClient();
  const todo = sources.slice(0, MAX_BULK_SOURCES);
  let added = 0;
  let existing = 0;
  let failed = invalid.length + (sources.length - todo.length);
  // A few at a time: each is its own audited RPC.
  for (let i = 0; i < todo.length; i += 6) {
    const results = await Promise.all(
      todo.slice(i, i + 6).map((src) =>
        supabase.rpc("admin_upsert_import_source", {
          p_id: null,
          p_kind: src.kind,
          p_handle: src.handle,
          p_title: null,
          p_default_region: field(formData, "region").slice(0, 100) || null,
          p_default_category_id: categoryId || null,
          p_auto_publish: field(formData, "autoPublish") === "1",
          p_is_active: true,
          p_interval_minutes: Math.round(interval),
        }),
      ),
    );
    for (const { error } of results) {
      if (!error) added++;
      else if (error.code === "23505") existing++;
      else {
        failed++;
        console.error("admin_upsert_import_source failed", error);
      }
    }
  }
  revalidatePath(backTo);
  redirect(
    `${backTo}?notice=bulk&added=${added}&existing=${existing}&failed=${failed}`,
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
