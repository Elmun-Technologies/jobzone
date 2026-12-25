"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { createClient } from "@/lib/supabase/server";

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

export async function setSiteBanner(formData: FormData): Promise<void> {
  const locale = normalizeAppLocale(field(formData, "locale"));
  const backTo = `/${locale}/admin/settings`;

  const value = {
    enabled: field(formData, "enabled") === "1",
    message: field(formData, "message").slice(0, 500),
    tone: field(formData, "tone") === "warning" ? "warning" : "info",
  };

  if (!hasSupabase()) {
    redirect(`${backTo}?notice=saved`);
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_setting", {
    p_key: "site_banner",
    p_value: value,
  });
  if (error) {
    console.error("admin_set_setting failed", error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
  revalidatePath("/", "layout");
  redirect(`${backTo}?notice=saved`);
}

export async function setDailyReport(formData: FormData): Promise<void> {
  const locale = normalizeAppLocale(field(formData, "locale"));
  const backTo = `/${locale}/admin/settings`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_daily_report", {
    p_enabled: field(formData, "enabled") === "1",
  });
  if (error) {
    console.error("admin_set_daily_report failed", error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
  redirect(`${backTo}?notice=saved`);
}
