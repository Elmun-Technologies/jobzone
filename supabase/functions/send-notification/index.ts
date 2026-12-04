// send-notification — central server-to-server notification entry point.
//
// Required function secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_TYPES = new Set([
  "application_update",
  "message",
  "job_match",
  "review",
  "system",
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const payload = await req.json().catch(() => ({}));
  const recipientId =
    typeof payload?.recipient_id === "string" ? payload.recipient_id.trim() : "";
  const type = typeof payload?.type === "string" ? payload.type.trim() : "system";
  const title =
    typeof payload?.title === "string" ? payload.title.trim().slice(0, 200) : "";
  const body =
    typeof payload?.body === "string"
      ? payload.body.trim().slice(0, 4000) || null
      : null;
  const data =
    payload?.data && typeof payload.data === "object" && !Array.isArray(payload.data)
      ? payload.data
      : {};

  if (!UUID_RE.test(recipientId) || !title || !ALLOWED_TYPES.has(type)) {
    return json(
      { ok: false, error: "valid recipient_id, type, and title are required" },
      400,
    );
  }

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { error } = await supa
    .from("notifications")
    .insert({ recipient_id: recipientId, type, title, body, data });

  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true });
});
