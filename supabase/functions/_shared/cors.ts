const STATIC_ALLOWED_ORIGINS = new Set([
  "https://yollla.uz",
  "https://www.yollla.uz",
]);

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;
  const envOrigin = (
    Deno.env.get("WEB_ORIGIN") ??
    Deno.env.get("NEXT_PUBLIC_SITE_URL") ??
    ""
  ).replace(/\/$/, "");
  if (envOrigin && origin === envOrigin) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export const corsHeaders = {
  "Access-Control-Allow-Origin": "https://www.yollla.uz",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-edge-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
};

/** Prefer the request Origin when it is a known first-party or local-dev host. */
export function corsFor(req?: Request): Record<string, string> {
  const origin = req?.headers.get("origin") ?? "";
  const allow = isAllowedOrigin(origin) ? origin : "https://www.yollla.uz";
  return { ...corsHeaders, "Access-Control-Allow-Origin": allow };
}

export function json(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsFor(req), "Content-Type": "application/json" },
  });
}
