import { GoogleAnalytics } from "@/components/analytics/google-analytics";
import { MetaPixel } from "@/components/analytics/meta-pixel";
import { PostHogProvider } from "@/components/analytics/posthog-provider";
import { YandexMetrica } from "@/components/analytics/yandex-metrica";

/**
 * The third-party trackers, mounted only once consent has been granted — the
 * caller (FirstVisitShell) owns that decision, because it is the component
 * allowed to read the cookie.
 *
 * Split out of the root layout so the layout itself never reads a cookie: the
 * scripts load behind a Suspense boundary while the page ships from the CDN.
 *
 * The ids come from the admin panel (Integratsiyalar) through the site config
 * (lib/site-integrations.ts), already checked against their formats; an
 * empty one renders nothing, so dev/preview without them stays silent.
 */
export function AnalyticsScripts({
  gaId,
  metrikaId,
  metaPixelId,
}: {
  gaId: string | null;
  metrikaId: string | null;
  metaPixelId: string | null;
}) {
  return (
    <>
      <GoogleAnalytics measurementId={gaId ?? ""} />
      <YandexMetrica counterId={metrikaId ?? ""} />
      <MetaPixel pixelId={metaPixelId ?? ""} />
      <PostHogProvider />
    </>
  );
}
