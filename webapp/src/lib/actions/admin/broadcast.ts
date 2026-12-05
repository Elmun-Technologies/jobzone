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

const AUDIENCES = new Set(["all", "seekers", "employers"]);

export async function sendBroadcast(formData: FormData): Promise<void> {
  const locale = normalizeAppLocale(field(formData, "locale"));
  const backTo = `/${locale}/admin/broadcast`;
  const title = field(formData, "title");
  const body = field(formData, "body");
  const audience = field(formData, "audience");
  const city = field(formData, "city");
  const sendEmail = formData.get("send_email") !== null;
  if (
    !title ||
    title.length > 200 ||
    body.length > 4000 ||
    !AUDIENCES.has(audience)
  ) {
    redirect(`${backTo}?notice=err`);
  }

  if (!hasSupabase()) {
    redirect(`${backTo}?notice=sent&count=0`);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_broadcast", {
    p_title: title,
    p_body: body || null,
    p_audience: audience,
    p_city: city.slice(0, 100) || null,
    p_send_email: sendEmail,
  });
  if (error) {
    console.error("admin_broadcast failed", error);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
  redirect(`${backTo}?notice=sent&count=${Number(data) || 0}`);
}
