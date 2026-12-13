"use server";

import { hasSupabase } from "@/lib/data/supabase-env";
import { limitFromError } from "@/lib/plan-limit";
import { createClient } from "@/lib/supabase/server";

export interface StartConversationState {
  ok?: boolean;
  conversationId?: string;
  signedOut?: boolean;
  error?: boolean;
  /** The plan's monthly limit of new chats with candidates (0117). */
  limit?: number;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens (or creates) the direct conversation with another user.
 *
 * Goes through `get_or_create_direct_conversation` (0067, hardened in 0091) —
 * the ONLY way a client can create a conversation.
 */
export async function startConversationWith(
  otherProfileId: string,
): Promise<StartConversationState> {
  const target = otherProfileId.trim();
  if (!UUID_RE.test(target) || !hasSupabase()) return { error: true };

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) return { error: true };
    if (!user) return { signedOut: true };
    if (target === user.id) return { error: true };

    const { data, error } = await supabase.rpc(
      "get_or_create_direct_conversation",
      { p_other: target },
    );
    const limit = limitFromError(error, "candidate_contact_limit");
    if (limit !== undefined) return { limit };
    if (error || !data) {
      console.error("startConversationWith failed", error);
      return { error: true };
    }
    return { ok: true, conversationId: String(data) };
  } catch (e) {
    console.error("startConversationWith failed", e);
    return { error: true };
  }
}

/**
 * Records that the signed-in participant has read `conversationId` up to now,
 * and marks any unread in-app `type = 'message'` notifications for that
 * conversation as read (complementing the DB trigger in migration 0091).
 */
export async function markConversationRead(
  conversationId: string,
): Promise<{ ok: boolean }> {
  const id = conversationId.trim();
  if (!UUID_RE.test(id) || !hasSupabase()) return { ok: false };

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false };

    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("conversation_participants")
      .update({ last_read_at: nowIso })
      .eq("conversation_id", id)
      .eq("profile_id", user.id);
    if (error) {
      console.error("markConversationRead failed", error.message);
      return { ok: false };
    }

    // Defense-in-depth alongside migration 0091's AFTER UPDATE trigger: clear
    // unread message notifications for this conversation even before 0091 runs.
    const { error: notifError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", user.id)
      .eq("type", "message")
      .eq("is_read", false)
      .contains("data", { conversation_id: id });
    if (notifError) {
      console.error(
        "markConversationRead notification sync failed",
        notifError.message,
      );
    }

    return { ok: true };
  } catch (e) {
    console.error("markConversationRead failed", e);
    return { ok: false };
  }
}
