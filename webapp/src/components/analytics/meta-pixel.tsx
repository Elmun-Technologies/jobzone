import Script from "next/script";

/**
 * Meta (Facebook) Pixel loader — powers ads retargeting and conversion
 * measurement on FB / Instagram. Renders nothing until a pixel id is set
 * (admin Integratsiyalar, or the `NEXT_PUBLIC_META_PIXEL_ID` fallback), so
 * the pipeline is committed today and lights up the instant an ad account is
 * wired.
 *
 * strategy="lazyOnload" defers the ~70KB fbevents.js loader to the idle
 * window after LCP; PageView still fires on that same idle tick so ads
 * attribution stays intact.
 *
 * Two calls once loaded:
 *
 * - `fbq('init', pixelId)`  — bind the pixel
 * - `fbq('track', 'PageView')` — first hit; downstream events go through
 *   `fbq('track', 'Lead')` / `fbq('trackCustom', …)` from track().
 */
export function MetaPixel({ pixelId }: { pixelId: string }) {
  if (!pixelId) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="lazyOnload">
        {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${pixelId}');
fbq('track','PageView');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
