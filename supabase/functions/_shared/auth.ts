import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

import { json } from "./cors.ts";
import { telegramBotToken, telegramWebhookSecret } from "./telegram-bot.ts";
import { timingSafeEqual } from "./timing-safe.ts";

export { timingSafeEqual };

/**
 * Fail-CLOSED shared-secret gate for server-to-server edge functions (those run
 * with verify_jwt = false and invoked by DB triggers / cron). Returns a Response
 * to short-circuit the request, or null when the caller is authorized.
 *
 * - If EDGE_SHARED_SECRET is unset → 503 (refuse; never run unauthenticated).
 * - If the x-edge-secret header is missing or wrong → 401.
 *
 * The comparison is constant-time to avoid leaking the secret via timing.
 */
export function requireEdgeSecret(req: Request): Response | null {
  const secret = Deno.env.get("EDGE_SHARED_SECRET");
  if (!secret) {
    return json({ ok: false, error: "service not configured" }, 503);
  }
  const got = req.headers.get("x-edge-secret") ?? "";
  if (!timingSafeEqual(got, secret)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  return null;
}

/**
 * Gate for user-facing Edge Functions that consume paid upstream APIs
 * (`generate-job-content`, `parse-resume`): permits EITHER a valid
 * `x-edge-secret` header (server-to-server) OR a verified signed-in Supabase
 * user JWT (`auth.getUser()` — which rejects bare `anon` API keys as well as
 * expired/banned sessions).
 */
export async function requireUserOrEdgeSecret(
  req: Request,
): Promise<Response | null> {
  const edgeSecret = Deno.env.get("EDGE_SHARED_SECRET");
  const gotEdge = req.headers.get("x-edge-secret");
  if (edgeSecret && gotEdge && timingSafeEqual(gotEdge, edgeSecret)) {
    return null;
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) {
    return json({ ok: false, error: "service not configured" }, 503);
  }

  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await asCaller.auth.getUser();
  if (error || !data?.user) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  return null;
}

/**
 * Fail-CLOSED gate for the Telegram webhook. Telegram calls this with no
 * Supabase JWT, so its only authenticity check is the `secret_token` set on
 * `setWebhook` (https://core.telegram.org/bots/api#setwebhook), which
 * Telegram echoes back on every update as `X-Telegram-Bot-Api-Secret-Token`.
 * The secret is TELEGRAM_WEBHOOK_SECRET, or derived from the bot token when
 * that is unset (`telegram-bot.ts`; the token is the admin panel's, else the
 * environment's); with neither, the gate refuses.
 */
export async function requireTelegramSecret(req: Request): Promise<Response | null> {
  const secret = telegramWebhookSecret(await telegramBotToken());
  if (!secret) {
    return json({ ok: false, error: "service not configured" }, 503);
  }
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!timingSafeEqual(got, secret)) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }
  return null;
}

/** First-factor role check only. requireAdmin also enforces database assurance. */
export function isAdminUser(user: { app_metadata?: Record<string, unknown> } | null): boolean {
  return user?.app_metadata?.role === "admin";
}

/**
 * Gate for admin-only functions called from the web panel with the admin's
 * session: a verified user JWT whose app_metadata.role is 'admin'.
 */
export async function requireAdmin(req: Request): Promise<Response | null> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ ok: false, error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) {
    return json({ ok: false, error: "service not configured" }, 503);
  }
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await asCaller.auth.getUser();
  if (error || !data?.user) return json({ ok: false, error: "unauthorized" }, 401);
  if (!isAdminUser(data.user)) return json({ ok: false, error: "forbidden" }, 403);
  const check = await asCaller.rpc("admin_assured");
  if (check.error || check.data !== true) return json({ ok: false, error: "second factor required" }, 403);
  return null;
}
