import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// The backend's own storage host, taken from the same build-time URL the
// clients talk to (self-hosted: https://yolla-api.oymoysklad.com). Public
// buckets only: avatars, company-media, intro-videos.
function storageImagePattern() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return [
      {
        protocol: url.protocol.replace(":", "") as "http" | "https",
        hostname: url.hostname,
        ...(url.port ? { port: url.port } : {}),
        pathname: "/storage/v1/object/public/**",
      },
    ];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dokploy builds from webapp/ alone, and some tests import the edge functions
  // in ../supabase. The build checks the app's own code; `pnpm typecheck`
  // (CI) still checks everything, tests included.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
          },
          {
            key: "Permissions-Policy",
            value:
              "geolocation=(self), camera=(self), microphone=(self), browsing-topics=()",
          },
        ],
      },
    ];
  },
  images: {
    // Only trusted first-party hosts. Our Storage serves every real
    // avatar / company logo / résumé attachment. No third-party placeholder
    // host allowed: seed_prod.sql (which used picsum.photos) has been
    // removed, and the launch invariant is "real data only".
    // Plus the Unsplash CDN, for the licensed stock photos of the trade
    // cards (lib/categories-meta.ts). Unsplash asks that its photos are
    // served from its own CDN.
    remotePatterns: [
      ...storageImagePattern(),
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/photo-*",
      },
    ],
  },
};

// Sentry build-time wrap — uploads source maps to Sentry so stack traces
// in the dashboard resolve to the original TypeScript, not the minified
// build. The wrap is a no-op when SENTRY_AUTH_TOKEN is unset (local dev,
// preview builds without the secret) so the Next build still succeeds
// without ever failing on missing credentials.
//
// `tunnelRoute` proxies Sentry ingest through the same origin so ad
// blockers that block `*.sentry.io` don't silently drop error reports —
// a Yolla-scale audience in UZ runs adblock heavily. Route lives at
// /monitoring; Next generates the proxy handler automatically.
//
// `widenClientFileUpload` lifts an old restriction so source maps for
// files inside app/ are actually uploaded. Source maps upload to Sentry
// and are then deleted from the build output by default
// (`sourcemaps.deleteSourcemapsAfterUpload: true`) so the deployed
// bundle doesn't ship them.
export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // Silence the "no auth token" warning on local builds — that's the
  // expected state anywhere the secret isn't set.
  silent: !process.env.SENTRY_AUTH_TOKEN,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
});
