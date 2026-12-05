"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/categories`;
}

async function runAdminRpc(
  fn: string,
  args: Record<string, unknown>,
  backTo: string,
): Promise<void> {
  if (!hasSupabase()) {
    updateTag("categories");
    updateTag("jobs");
    revalidatePath(backTo);
    return;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`${fn} failed`, error);
    redirect(`${backTo}?notice=err`);
  }
  updateTag("categories");
  updateTag("jobs");
  revalidatePath(backTo);
}

export async function upsertCategory(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  const name = field(formData, "name");
  const slug = field(formData, "slug").toLowerCase();
  const bannerUrl = field(formData, "bannerUrl");
  if (!name || !SLUG_RE.test(slug)) redirect(`${backTo}?notice=err`);
  if (id && !UUID_RE.test(id)) redirect(`${backTo}?notice=err`);
  if (bannerUrl && !/^https:\/\/\S+$/i.test(bannerUrl)) {
    redirect(`${backTo}?notice=err`);
  }

  const parsedOrder = Number.parseInt(field(formData, "sortOrder"), 10);
  await runAdminRpc(
    "admin_upsert_category",
    {
      p_id: id || null,
      p_name: name.slice(0, 120),
      p_slug: slug.slice(0, 80),
      p_icon: field(formData, "icon").slice(0, 64) || null,
      p_sort_order: Number.isFinite(parsedOrder) ? parsedOrder : 0,
      p_is_active: field(formData, "isActive") !== "0",
      p_banner_url: bannerUrl || null,
    },
    backTo,
  );
}

export async function setCategoryActive(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const id = field(formData, "id");
  if (!UUID_RE.test(id)) redirect(`${backTo}?notice=err`);

  await runAdminRpc(
    "admin_set_category_active",
    { p_id: id, p_active: field(formData, "active") === "1" },
    backTo,
  );
}
