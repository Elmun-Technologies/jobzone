"use client";

import {
  Bookmark,
  Briefcase,
  Home,
  LayoutDashboard,
  MapPin,
  Search,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { useSession } from "@/components/auth/session-provider";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

interface Tab {
  href: string;
  labelKey: string;
  Icon: LucideIcon;
  /** Marks this tab active for the whole subtree, not just the exact path. */
  match?: string;
}

/**
 * The phone-sized bottom navigation (below `md`).
 *
 * Every local job app the market actually uses — and the Yolla mobile app
 * itself — puts its four or five destinations in a thumb-reachable bar rather
 * than behind a hamburger. The web app had only the drawer, which costs a tap
 * and a decision before a visitor can reach Jobs or their saved list; the
 * drawer stays (it holds language, theme and the secondary links), this makes
 * the primary ones one tap away and shows where you are.
 *
 * Not a duplicate of `navModel`: that is the header's mode-aware link set,
 * this is the fixed destination bar, and the two are allowed to differ.
 *
 * Mounted from the layout rather than from `SiteHeader`, because the header is
 * `sticky` with `backdrop-blur` — that creates a containing block, and a
 * `fixed` child of it is positioned against the 64px header instead of the
 * viewport (the same trap that made the drawer portal to `<body>`).
 */
export function MobileTabBar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { signedIn, isEmployer } = useSession();

  // The admin panel is a desktop tool with its own chrome — no consumer bar.
  if (pathname.startsWith("/admin")) return null;

  // A signed-in employer gets the hiring bar; guests and seekers get the
  // seeker bar even while browsing /employer/jobs/new (guest-first posting),
  // because every hiring destination behind it is gated.
  const tabs: Tab[] = isEmployer
    ? [
        { href: "/employer", labelKey: "dashboard", Icon: LayoutDashboard },
        {
          href: "/employer/jobs",
          labelKey: "vacancies",
          Icon: Briefcase,
          match: "/employer/jobs",
        },
        { href: "/employer/candidates", labelKey: "candidates", Icon: Users },
        { href: "/account", labelKey: "account", Icon: User },
      ]
    : [
        { href: "/", labelKey: "home", Icon: Home },
        // In the middle, under the thumb: the map is how this site is meant
        // to be searched.
        { href: "/jobs", labelKey: "jobs", Icon: Search, match: "/jobs" },
        { href: "/explore", labelKey: "map", Icon: MapPin, match: "/explore" },
        {
          href: "/account/bookmarks",
          labelKey: "saved",
          Icon: Bookmark,
          match: "/account/bookmarks",
        },
        {
          // Auth-last: a guest tapping "Account" gets the sign-in page, not a
          // gated redirect bounce. Until the browser has resolved the session
          // (`null`), /account is the safer target — it redirects a guest to
          // sign-in anyway, whereas the reverse would bounce a signed-in user
          // through a sign-in page they don't need.
          href: signedIn === false ? "/sign-in" : "/account",
          labelKey: "account",
          Icon: User,
        },
      ];

  return (
    <nav
      aria-label={t("tabBar")}
      // `pb-[env(safe-area-inset-bottom)]`: iOS home-indicator clearance, so
      // the labels don't sit under the gesture bar. The matching space at the
      // end of the page comes from the body padding set in the layout.
      className="border-border bg-background/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid auto-cols-fr grid-flow-col">
        {tabs.map(({ href, labelKey, Icon, match }) => {
          const active = match
            ? pathname === match || pathname.startsWith(`${match}/`)
            : pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-primary-ink font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-5", active && "fill-primary/25")} />
                <span className="max-w-full truncate px-1">{t(labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
