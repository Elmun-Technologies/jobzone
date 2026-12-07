import { FilePlus2, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  labelKey: string;
}
export interface NavModel {
  employerMode: boolean;
  links: NavItem[];
  cta: { href: string; labelKey: string; Icon: LucideIcon };
}

/**
 * The mode-aware header nav + CTA (seeker vs employer, from the path). Shared
 * by the desktop nav (header-nav) and the mobile drawer (mobile-menu) so the
 * two never drift. Labels are i18n keys under the "nav" namespace.
 */
export function navModel(
  pathname: string,
  signedIn: boolean,
  isEmployerAccount: boolean,
): NavModel {
  if (pathname.startsWith("/employer")) {
    // Signed-in employers review candidates; everyone else (guest / seeker) is
    // sent to post a vacancy first — no vacancies, no résumés to review.
    return {
      employerMode: true,
      links: [
        { href: "/employer", labelKey: "dashboard" },
        { href: "/employer/jobs", labelKey: "vacancies" },
        { href: "/employer/company/edit", labelKey: "company" },
        // The way back to the seeker side, which on desktop no longer has a
        // segmented toggle beside the logo (the drawer keeps RoleToggle).
        { href: "/", labelKey: "forSeekers" },
      ],
      cta:
        signedIn && isEmployerAccount
          ? {
              href: "/employer/candidates",
              labelKey: "candidates",
              Icon: Users,
            }
          : {
              href: "/employer/jobs/new",
              labelKey: "postVacancy",
              Icon: FilePlus2,
            },
    };
  }
  return {
    employerMode: false,
    links: [
      // No "Home" link: the Yollla wordmark to its left already goes there,
      // so it was one nav slot spent on a destination the user already has.
      { href: "/jobs", labelKey: "jobs" },
      { href: "/explore", labelKey: "mapLong" },
      { href: "/companies", labelKey: "companies" },
      { href: "/telegram", labelKey: "telegram" },
      // The employer side as a plain link, not a segmented toggle next to
      // the logo: the toggle, the nav and three icon toggles in one row was
      // what made the header read as a control panel. Saved jobs live in the
      // tab bar (phones) and behind the heart in the header (desktop).
      { href: "/employer", labelKey: "forEmployers" },
    ],
    cta: { href: "/resumes/new", labelKey: "createResume", Icon: FilePlus2 },
  };
}

/** The employer dashboard is an exact destination, not the entire employer area. */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/" || href === "/employer") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
