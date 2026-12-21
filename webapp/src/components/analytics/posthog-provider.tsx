"use client";

import { useEffect } from "react";
import { currentPage } from "@/lib/analytics/privacy";
import { onPublicEvent } from "@/lib/analytics/track";

/** Use PostHog's ingestion API directly. No browser SDK, persistence, remote
 * settings, DOM autocapture, replay, location enrichment or retries. */
export function PostHogProvider({ route }: { route: string }) {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key || !crypto.randomUUID || currentPage() !== route) return;
    let endpoint: URL;
    try {
      endpoint = new URL(
        "/i/v0/e/",
        process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
      );
      if (
        endpoint.protocol !== "https:" ||
        endpoint.username ||
        endpoint.password
      )
        return;
    } catch {
      return;
    }
    const controller = new AbortController();
    const distinct_id = crypto.randomUUID();
    function capture(event: string, properties: object) {
      if (controller.signal.aborted || currentPage() !== route) return;
      void fetch(endpoint, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          event,
          distinct_id,
          properties: {
            ...properties,
            route,
            $process_person_profile: false,
            $geoip_disable: true,
          },
        }),
      }).catch(() => {});
    }
    const unsubscribe = onPublicEvent(capture);
    capture("page_view", {});
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [route]);
  return null;
}
