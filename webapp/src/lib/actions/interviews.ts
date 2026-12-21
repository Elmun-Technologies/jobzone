"use server";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function interviewReply(
  id: string,
  action: string,
  revision: string | null,
  times: string[],
) {
  if (
    !["offer", "decline", "cancel", "accept"].includes(action) ||
    !Array.isArray(times) ||
    times.length > 2
  )
    return false;
  const db = await createClient();
  const { error } = await db.rpc("interview_reply", {
    p_application: id,
    p_action: action,
    p_revision: revision,
    p_slots: action === "offer" ? times : null,
    p_time: action === "accept" ? times[0] : null,
  });
  if (error) return false;
  revalidatePath("/[locale]/employer", "page");
  revalidatePath("/[locale]/account/applications", "page");
  return true;
}
export async function completeLesson(course: string, answer: number) {
  const db = await createClient();
  const { data, error } = await db.rpc("complete_lesson", {
    p_course: course,
    p_answer: answer,
  });
  if (error) return null;
  if (data) revalidatePath("/[locale]/account/learning", "page");
  return Boolean(data);
}
export async function changeShift(id: string, action: string) {
  const db = await createClient();
  const { error } = await db.rpc("shift_action", {
    p_id: id,
    p_action: action,
  });
  if (error) return false;
  revalidatePath("/[locale]/employer", "page");
  revalidatePath("/[locale]/account/applications", "page");
  revalidatePath("/[locale]/jobs/shifts", "page");
  return true;
}
