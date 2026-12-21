// Self-service deletion. Deploy 0132 first. The service client receives only
// the verified caller's id, never a user id or file path from the request.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsFor, json } from "../_shared/cors.ts";
import { deleteAccount } from "./cleanup.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsFor(req) });
  }
  const fail = (error: string, status: number) =>
    json({ ok: false, error }, status, req);
  if (req.method !== "POST") return fail("method_not_allowed", 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) {
    return fail("service_not_configured", 503);
  }

  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)
    ?.[1];
  if (!token) return fail("no_session", 401);

  try {
    const options = {
      auth: { autoRefreshToken: false, persistSession: false },
    };
    const caller = createClient(url, anonKey, options);
    const { data, error } = await caller.auth.getUser(token);
    if (error && (!error.status || error.status >= 500)) {
      return fail("service_unavailable", 503);
    }
    if (error || !data?.user?.id) return fail("invalid_session", 401);
    const userId = data.user.id;
    const service = createClient(url, serviceKey, options);

    // Do not retain arbitrary request text, IP headers or service errors.
    // The database records a receipt only when the Auth cascade commits.
    const result = await deleteAccount(userId, {
      async list() {
        const { data, error } = await service.rpc("account_storage_batch", {
          p_user: userId,
        });
        if (error) throw error;
        return data;
      },
      async remove(bucket, names) {
        const { error } = await service.storage.from(bucket).remove(names);
        if (error) throw error;
      },
      async deleteUser() {
        const { error } = await service.auth.admin.deleteUser(userId);
        if (error) throw error;
      },
    });
    if (result === "cleanup_pending") return fail(result, 503);
    if (result === "delete_failed") return fail(result, 500);
    return json({ ok: true }, 200, req);
  } catch {
    return fail("service_unavailable", 503);
  }
});
