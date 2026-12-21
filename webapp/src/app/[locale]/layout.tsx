import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Analytics as VercelAnalytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

import { LocalAreaProvider } from "@/lib/use-local-area";
import { SessionProvider } from "@/components/auth/session-provider";
import { SavedJobsProvider } from "@/components/jobs/saved-jobs-provider";
import { FirstVisitShell } from "@/components/layout/first-visit-shell";
import { MobileTabBar } from "@/components/layout/mobile-tab-bar";
import { SiteBanner } from "@/components/layout/site-banner";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteConfigProvider } from "@/components/site-config/site-config-provider";
import { Toaster } from "@/components/ui/toast";
import { routing } from "@/i18n/routing";
import { THEME_COOKIE, themeCookieString } from "@/lib/theme";
import { localeAlternates, siteUrl, socialMetadata } from "@/lib/seo";
import { getSiteIntegrations } from "@/lib/site-integrations";

import "@fontsource-variable/archivo/wght.css";
import "@fontsource-variable/manrope/wght.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "../globals.css";

// Pre-render every locale at build time.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// theme-color is a Viewport field in Next 13.2+ (the old metadata.themeColor
// is deprecated). Bind it to the same volt-on-ink pair the design tokens use
// so mobile browsers tint the address bar to match the app.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#111113" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

// Public verification / analytics IDs and the Maps key come from the admin
// panel (Integratsiyalar, public_integrations()), with the old NEXT_PUBLIC_*
// env vars as a fallback (lib/site-integrations.ts). NO hardcoded defaults: a
// hardcoded value runs on every preview branch too, contaminating the
// production stream with dev traffic. The read is a cached fetch, so this
// layout stays static / ISR; a save in the panel expires it at once.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [t, site] = await Promise.all([
    getTranslations({ locale, namespace: "meta" }),
    getSiteIntegrations(),
  ]);
  // metadataBase resolves every relative canonical/og:url/twitter:image below
  // it — without it Next warns and drops relative URLs at build time.
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t("title"), template: "%s · Yolla" },
    description: t("description"),
    applicationName: "Yolla",
    // Alternates on the layout only cover the localized root (/uz, /ru, /en).
    // Every child page redeclares its own alternates via localeAlternates(...)
    // so canonicals + hreflang are self-referencing on every URL Google finds.
    alternates: localeAlternates(locale, ""),
    ...socialMetadata(locale, null, t("title"), t("description")),
    manifest: "/manifest.webmanifest",
    icons: { icon: "/icon.svg" },
    verification: {
      ...(site.googleVerification ? { google: site.googleVerification } : {}),
      ...(site.yandexVerification ? { yandex: site.yandexVerification } : {}),
      ...(site.bingVerification
        ? { other: { "msvalidate.01": site.bingVerification } }
        : {}),
    },
  };
}

// The theme, applied before first paint on every document load. The server
// deliberately does not render it: reading the cookie here would make this
// layout dynamic and, with it, every route in the app (see lib/theme.ts).
// The language switch is a document load precisely so this script gets to run
// again and the choice survives it (lib/locale-nav.ts).
//
// With no saved choice the site opens dark — the shared app/web look; light
// stays one tap away in the header toggle.
//
// It reads the cookie FIRST and localStorage second, and it never bails early:
// an earlier version returned as soon as it saw a cookie, on the assumption
// that the server had already rendered the class — with the server out of that
// business, that early return meant every returning dark-mode visitor got a
// white page until they toggled again.
const THEME_SCRIPT = `(function(){try{var d=document.documentElement;var m=/(?:^|; )${THEME_COOKIE}=(dark|light)/.exec(document.cookie);var t=m?m[1]:localStorage.getItem('theme');if(t!=='dark'&&t!=='light'){t='dark';}d.classList.toggle('dark',t==='dark');try{localStorage.setItem('theme',t);}catch(e){}document.cookie=t==='dark'?'${themeCookieString("dark")}':'${themeCookieString("light")}';}catch(e){}})();`;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const site = await getSiteIntegrations();

  return (
    <html lang={locale} className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/* `pb-[var(--tabbar)]` clears the fixed phone tab bar; the token is 0 from
          `md` up, where the bar is hidden (see globals.css). */}
      <body className="bg-background text-foreground flex min-h-full flex-col pb-[var(--tabbar)] font-sans">
        <NextIntlClientProvider>
          <SiteConfigProvider value={site}>
            {/* Both providers resolve who is looking in the browser: the session
              (header, drawer, tab bar) and the visitor's saved jobs. Asking the
              server for either is what used to keep every page — including the
              vacancy pages Google crawls — off the CDN, because one
              per-visitor read anywhere in this tree makes the whole route
              render per request. */}
            <SessionProvider>
              <LocalAreaProvider>
                <SavedJobsProvider>
                  <SiteBanner />
                  <SiteHeader />
                  <main className="flex-1">{children}</main>
                  <SiteFooter />
                  <MobileTabBar />
                  {/* Cookie bar, first-visit language sheet and the trackers they
                gate — all read from document.cookie / navigator, one tick after
                hydration. Nothing here paints above the fold. */}
                  <FirstVisitShell locale={locale} />
                  {/* Mounted once for the whole app: toast() pushes to a
                module-level store, so any client component can raise one
                without a provider in its own tree. */}
                  <Toaster />
                </SavedJobsProvider>
              </LocalAreaProvider>
            </SessionProvider>
          </SiteConfigProvider>
        </NextIntlClientProvider>
        {/* Vercel first-party analytics: Web Analytics (traffic) + Speed
            Insights (real-user Core Web Vitals — LCP/INP/CLS). No cookie
            banner needed, no third-party host. Both no-op in dev. */}
        <VercelAnalytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
