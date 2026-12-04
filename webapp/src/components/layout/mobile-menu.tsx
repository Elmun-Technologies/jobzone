"use client";

import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useSession } from "@/components/auth/session-provider";
import { buttonVariants } from "@/components/ui/button";
import { SoundToggle } from "@/components/ui/sound-toggle";
import { useModal } from "@/hooks/use-modal";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { LocaleSwitcher } from "./locale-switcher";
import { isNavItemActive, navModel } from "./nav-model";
import { RoleToggle } from "./role-toggle";
import { ThemeToggle } from "./theme-toggle";

/**
 * The mobile navigation drawer (below `xl`, where the desktop nav is hidden
 * — see header-nav.tsx for why xl, not lg). A hamburger opens a slide-in
 * sheet with the seeker⇄employer toggle, the mode-aware links (same
 * navModel as the desktop nav), and the primary CTA — so a phone/tablet user
 * can actually reach Jobs / Companies / About / Saved and switch audience.
 * Closes on navigation, backdrop tap, or Escape.
 */
export function MobileMenu({ employerHref }: { employerHref: string }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const { signedIn, isEmployer } = useSession();
  const [open, setOpen] = useState(false);
  // The overlay is portaled to <body>: the sticky header uses backdrop-blur,
  // which creates a containing block that would otherwise trap our `fixed`
  // overlay inside the 64px header instead of the viewport.
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);
  const { links, cta } = navModel(pathname, signedIn === true, isEmployer);
  const dismiss = useCallback(() => setOpen(false), []);
  const dialogRef = useModal(open && mounted, dismiss);

  // Close on route change.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);

  return (
    <div className="xl:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("openMenu")}
        aria-expanded={open}
        aria-controls={open ? "mobile-navigation" : undefined}
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "px-2.5",
        )}
      >
        <Menu className="size-4" />
      </button>

      {open && mounted
        ? createPortal(
            <div className="fixed inset-0 z-[60]">
              <button
                type="button"
                aria-label={t("closeMenu")}
                tabIndex={-1}
                aria-hidden="true"
                onClick={dismiss}
                className="bg-foreground/40 absolute inset-0 backdrop-blur-sm"
              />
              <div
                ref={dialogRef}
                id="mobile-navigation"
                role="dialog"
                aria-modal="true"
                aria-label={t("openMenu")}
                tabIndex={-1}
                className="bg-background absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto p-5 shadow-xl"
              >
                <div className="flex items-center justify-between">
                  <RoleToggle employerHref={employerHref} />
                  <button
                    type="button"
                    onClick={dismiss}
                    aria-label={t("closeMenu")}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "px-2.5",
                    )}
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <nav className="flex flex-col gap-1">
                  {links.map((l) => {
                    const activePath = isNavItemActive(pathname, l.href);
                    return (
                      <Link
                        key={l.href}
                        href={l.href}
                        aria-current={activePath ? "page" : undefined}
                        className={cn(
                          "rounded-lg px-3 py-2.5 text-base font-medium transition-colors",
                          activePath
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted",
                        )}
                      >
                        {t(l.labelKey)}
                      </Link>
                    );
                  })}
                </nav>

                {/* Locale, theme and sound live here below xl (hidden in the
                    header to keep it from overflowing on phones/tablets).
                    Stacked, not one row: the three language pills already fill
                    the drawer's 288px, so a row with the icon buttons beside
                    them pushed them off its right edge — where they were
                    focusable and completely untappable. */}
                <div className="mt-auto flex flex-col gap-2">
                  <LocaleSwitcher compact={false} />
                  <div className="flex items-center gap-1">
                    <ThemeToggle />
                    <SoundToggle />
                  </div>
                </div>

                <Link
                  href={cta.href}
                  className={cn(
                    buttonVariants({ variant: "primary", size: "md" }),
                    "w-full gap-1.5",
                  )}
                >
                  <cta.Icon className="size-4" />
                  {t(cta.labelKey)}
                </Link>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
