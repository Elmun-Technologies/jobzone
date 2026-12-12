import "server-only";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

import type { AdminTelegramBotStatus } from "../types";

interface SetupResponse {
  ok?: boolean;
  configured?: boolean;
  tokenValid?: boolean;
  error?: string | null;
  bot?: { username?: string | null; name?: string | null };
  webhook?: {
    target?: string | null;
    connected?: boolean;
    pending?: number;
    lastError?: string | null;
    lastErrorAt?: string | null;
    error?: string | null;
  };
}

/**
 * The bot's state, from the `telegram-setup` edge function, called with the
 * admin's own session. Asking also connects the bot's webhook when it is not
 * (ensureTelegramWebhook), so opening the page is the whole setup once the
 * token is on the server. `force` sets the webhook again.
 *
 * Null when the function cannot be reached (backend down, not deployed).
 */
export async function getTelegramBotStatus(
  force = false,
): Promise<AdminTelegramBotStatus | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<SetupResponse>(
      "telegram-setup",
      { body: { force }, timeout: force ? 15_000 : 8_000 },
    );
    if (error || !data?.ok) {
      if (error) console.error("telegram-setup failed", error);
      return null;
    }
    return {
      configured: Boolean(data.configured),
      tokenValid: data.tokenValid !== false,
      botUsername: data.bot?.username ?? null,
      botName: data.bot?.name ?? null,
      webhookConnected: Boolean(data.webhook?.connected),
      webhookTarget: data.webhook?.target ?? null,
      pendingUpdates: Number(data.webhook?.pending ?? 0),
      lastError: data.webhook?.lastError ?? null,
      lastErrorAt: data.webhook?.lastErrorAt ?? null,
      error: data.webhook?.error ?? data.error ?? null,
    };
  } catch (e) {
    console.error("getTelegramBotStatus failed", e);
    return null;
  }
}
