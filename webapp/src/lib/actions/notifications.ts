"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";

/**
 * Marks one notification read. RLS restricts the update to the recipient's own
 * rows; returns `{ ok }` so client callers can refresh the header unread badge
 * only after the write commits (or roll back optimistic UI on failure).
 */
export async function markNotificationRead(
  id: string,
  locale: string,
): Promise<{ ok: boolean }> {
  if (!id) return { ok: false };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("recipient_id", user.id);
  if (error) {
    console.error("markNotificationRead failed", error);
    return { ok: false };
  }
  revalidatePath(`/${locale}/account/notifications`);
  return { ok: true };
}

/** Marks every unread notification read (the list page's bulk action). */
export async function markAllNotificationsRead(
  locale: string,
): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("recipient_id", user.id)
    .eq("is_read", false);
  if (error) {
    console.error("markAllNotificationsRead failed", error);
    return { ok: false };
  }
  revalidatePath(`/${locale}/account/notifications`);
  return { ok: true };
}
