// agora-token — mints a short-lived Agora RTC token for a channel (Phase 8).
//
// The Agora App Certificate stays server-side; the client only ever receives a
// scoped, expiring token. Called by the Flutter `SupabaseCallTokenProvider`.
//
// Required secrets: SUPABASE_URL, SUPABASE_ANON_KEY, AGORA_APP_ID, AGORA_APP_CERTIFICATE

import { requireUserOrEdgeSecret } from "../_shared/auth.ts";
import { corsHeaders, json } from "../_shared/cors.ts";

const CHANNEL_RE = /^[A-Za-z0-9_:-]{1,64}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Require an authenticated non-anon user session (or x-edge-secret) before
  // minting any RTC publisher token.
  const denied = await requireUserOrEdgeSecret(req);
  if (denied) return denied;

  const payload = await req.json().catch(() => ({}));
  const channel = typeof payload?.channel === "string" ? payload.channel.trim() : "";
  if (!CHANNEL_RE.test(channel)) {
    return json({ ok: false, error: "invalid channel" }, 400);
  }
  const uid = Math.max(0, Math.trunc(Number(payload?.uid) || 0));
  const expireSeconds = Math.min(
    Math.max(Math.trunc(Number(payload?.expireSeconds) || 3600), 60),
    7200,
  );

  const appId = Deno.env.get("AGORA_APP_ID");
  const appCertificate = Deno.env.get("AGORA_APP_CERTIFICATE");
  if (!appId || !appCertificate) {
    return json({ ok: false, error: "agora not configured" }, 501);
  }

  return json(
    { ok: false, error: "token builder not wired", channel, uid, expireSeconds },
    501,
  );
});
