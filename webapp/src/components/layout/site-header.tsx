import { Link } from "@/i18n/navigation";

import { HeaderAuth } from "./header-auth";
import { HeaderNav } from "./header-nav";
import { LocaleSwitcher } from "./locale-switcher";
import { MobileMenu } from "./mobile-menu";
import { YollaLogo } from "./yolla-logo";

// One destination for both audiences: /employer renders the dashboard for a
// signed-in employer and the landing for everyone else. It used to send guests
// straight to the empty post form, which asked for work before saying what
// hiring here gets you.
const EMPLOYER_HREF = "/employer";

/**
 * Top navigation: a floating white bar on the canvas — logo, four links, the
 * language pill, one call to action and the account.
 *
 * Deliberately short. The previous header carried an audience toggle, the
 * nav, a language pill, a theme switch, a sound switch, the CTA and the
 * account in one row, which is what made it read as a control panel and
 * overflow around 1024px. The employer side is now a link in the nav, and the
 * theme/sound switches moved to the footer and the drawer.
 *
 * Nothing here touches the request. Who is signed in is resolved in the
 * browser (SessionProvider) and consumed by the three parts that care —
 * HeaderNav, HeaderAuth and MobileMenu. That is what lets a vacancy page or a
 * category landing be prerendered and served from the CDN.
 */
export function SiteHeader() {
  return (
    // The page fades out behind the bar (before:): without it, scrolled
    // content showed in the gap above the floating pill and around its
    // rounded ends, and ran into the text right under it.
    <header className="before:from-background before:to-background/0 sticky top-0 z-50 px-2 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-bottom-3 before:-z-10 before:bg-linear-to-b before:from-70% sm:px-4 sm:pt-3">
      <div className="border-border/70 bg-card/90 mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 rounded-full border pr-2 pl-4 shadow-[0_1px_2px_rgb(0_0_0/0.04)] backdrop-blur sm:h-16 sm:gap-4 sm:pr-3 sm:pl-6">
        <Link href="/" className="shrink-0">
          <YollaLogo />
        </Link>

        <HeaderNav />

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden md:block">
            <LocaleSwitcher />
          </div>
          <HeaderAuth />
          <MobileMenu employerHref={EMPLOYER_HREF} />
        </div>
      </div>
    </header>
  );
}
