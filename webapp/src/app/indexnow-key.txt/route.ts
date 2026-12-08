import { indexNowKey } from "@/lib/indexnow";

// Read per request: the key comes from the deploy's env, never baked into a
// build that a later env change would leave stale.
export const dynamic = "force-dynamic";

/**
 * The IndexNow key file. Submissions (sent by the telegram-channel-post edge
 * function when a vacancy opens) name this URL as their keyLocation; Yandex
 * and Bing fetch it to check that the key belongs to this site. The body must
 * be the key and nothing else.
 *
 * 404 while INDEXNOW_KEY is unset or malformed, so a half-configured deploy
 * never publishes a key the engines would reject.
 */
export function GET(): Response {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
