"use client";

import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { currentPage, publicMetric, publicPage } from "@/lib/analytics/privacy";
import { onPublicEvent } from "@/lib/analytics/track";
import { validPublicValue } from "@/lib/site-config";
import { PostHogProvider } from "./posthog-provider";

/** Third-party page scripts never run in Yolla's document. The frame has
 * an opaque origin, so only send the public IDs and projected event data. */
function CounterFrame({
  ga,
  ym,
  route,
}: {
  ga: string | null;
  ym: string | null;
  route: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(
    () =>
      onPublicEvent((name, props) => {
        if (currentPage() === route)
          frame.current?.contentWindow?.postMessage({ name, props }, "*");
      }),
    [route],
  );
  return (
    <iframe
      ref={frame}
      src="/analytics-frame.html"
      hidden
      title="Analytics"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      onLoad={() => {
        if (currentPage() === route)
          frame.current?.contentWindow?.postMessage({ ga, ym, route }, "*");
      }}
    />
  );
}

export function AnalyticsScripts({
  gaId,
  metrikaId,
}: {
  gaId: string | null;
  metrikaId: string | null;
}) {
  const path = usePathname();
  const route = publicPage(path);
  if (!route || currentPage() !== route) return null;
  const ga = validPublicValue("google_analytics_id", gaId);
  const ym = validPublicValue("yandex_metrika_id", metrikaId);
  // A general analytics preference is not permission for Meta ad pixels.
  return (
    <>
      {ga || ym ? (
        <CounterFrame key={path} route={route} ga={ga} ym={ym} />
      ) : null}
      <PostHogProvider key={"posthog" + path} route={route} />
      <Analytics
        path={route}
        route={route}
        beforeSend={publicMetric}
        debug={false}
      />
      <SpeedInsights route={route} beforeSend={publicMetric} debug={false} />
    </>
  );
}
