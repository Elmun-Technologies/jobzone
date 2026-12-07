"use client";

import { useTranslations } from "next-intl";

import { useSession } from "@/components/auth/session-provider";
import { buttonVariants } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { isNavItemActive, navModel } from "./nav-model";

// Responsive overrides must come AFTER buttonVariants: tailwind-merge keeps
// the last display utility, so "hidden" before the variants' "inline-flex"
// would be silently discarded and the CTA would never leave the phone header.
const ctaCls = cn(
  buttonVariants({ variant: "outline", size: "sm" }),
  "hidden gap-1.5 lg:inline-flex",
);

/**
 * The desktop primary nav + CTA, switched by the seeker⇄employer mode (mode
 * is path-based: everything under `/employer` is the employer side). Links
 * show from `lg`; the drawer (mobile-menu) covers everything below that from
 * the same navModel so the two never drift.
 */
export function HeaderNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { signedIn, isEmployer } = useSession();
  // `signedIn === null` (the session is still being read in the browser) falls
  // through as "not yet an employer": the only difference it makes is the
  // employer-mode CTA, and "Post a vacancy" is the right invitation for anyone
  // we can't identify.
  const { links, cta } = navModel(pathname, signedIn === true, isEmployer);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 lg:justify-between">
      {/* The wide-screen twin of the phone tab bar: the same name. */}
      <nav
        aria-label={t("tabBar")}
        className="hidden min-w-0 items-center gap-1 lg:flex"
      >
        {links.map((l) => {
          const active = isNavItemActive(pathname, l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-full px-3.5 py-2 text-[0.9375rem] font-medium whitespace-nowrap transition-colors",
                active
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(l.labelKey)}
            </Link>
          );
        })}
      </nav>
      <Link href={cta.href} className={ctaCls}>
        <cta.Icon className="size-4" />
        {t(cta.labelKey)}
      </Link>
    </div>
  );
}
