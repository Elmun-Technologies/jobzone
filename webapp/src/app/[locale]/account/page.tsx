import { hiringCopy } from "@/components/hiring/copy";
import {
  Archive,
  BadgeCheck,
  Bell,
  BellRing,
  Bookmark,
  Briefcase,
  Building2,
  ChevronRight,
  Eye,
  FileText,
  Gem,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Sparkles,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AvatarUpload } from "@/components/account/avatar-upload";
import { PageEvent } from "@/components/analytics/page-event";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { StatCard } from "@/components/ui/stat-card";
import { signOutAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/user";
import { getMyApplications } from "@/lib/data/applications";
import { getBookmarkedJobIds } from "@/lib/data/bookmarks";
import { getCompanyRating } from "@/lib/data/companies";
import { getEmployerStats, getMyCompany, getMyRole } from "@/lib/data/employer";
import { getMyProfileDetails } from "@/lib/data/profile";
import { getMyResume, type ResumeDraft } from "@/lib/data/resume";
import { getSubscriptionSettings } from "@/lib/data/subscriptions";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page. Render per request — getCurrentUser()'s try/catch
// swallows the cookies() dynamic signal, so without this Next.js bakes the
// build-time redirect (no session at prerender) into static HTML and bounces
// even signed-in users to sign-in.
export const dynamic = "force-dynamic";

type Item = {
  href: string;
  label: string;
  icon: LucideIcon;
  featured?: boolean;
};

// How "complete" the seeker's résumé is — the same signals an employer now sees
// on the applicant page. Drives the progress bar + CTA on the résumé card.
type ResumeSection =
  | "basics"
  | "summary"
  | "experience"
  | "education"
  | "languages"
  | "salary"
  | "phone";

function resumeReadiness(r: ResumeDraft): {
  done: number;
  total: number;
  pct: number;
  missing: ResumeSection[];
} {
  const checks: [ResumeSection, boolean][] = [
    [
      "basics",
      Boolean(r.fullName && r.positions.length > 0 && (r.city || r.region)),
    ],
    ["summary", Boolean(r.summary)],
    ["experience", r.experiences.length > 0 || Boolean(r.experienceLevel)],
    ["education", r.educations.length > 0],
    ["languages", Object.keys(r.languages).length > 0],
    ["salary", Boolean(r.expectedSalary)],
    ["phone", Boolean(r.phone)],
  ];
  const total = checks.length;
  const missing = checks.filter(([, ok]) => !ok).map(([key]) => key);
  const done = total - missing.length;
  return { done, total, pct: Math.round((done / total) * 100), missing };
}

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  // signUpAction (immediate-session path) and the /auth/callback confirmation
  // both tack `signup=1` onto the redirect so the funnel event fires exactly
  // once, on the first authenticated view of /account.
  const justSignedUp = sp.signup === "1";

  // Proxy already gates this route; this is the secure (DAL-style) check.
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/sign-in`);

  const t = await getTranslations("account");
  const te = await getTranslations("employer");
  const tn = await getTranslations("nav");
  const tset = await getTranslations("settings");
  const tarch = await getTranslations("archived");
  const role = await getMyRole();
  const isEmployer = role === "employer";

  // One account = one role: show that role's tools, never both. Employers get
  // the hiring tools; seekers get their applications/saved. A short shared
  // tail (messages, notifications, profile) applies to either.
  const roleItems: Item[] = isEmployer
    ? [
        {
          href: "/employer",
          label: t("employerArea"),
          icon: LayoutDashboard,
          featured: true,
        },
        { href: "/employer/jobs", label: te("myJobs"), icon: Briefcase },
        {
          href: "/employer/company/edit",
          label: te("editCompany"),
          icon: Building2,
        },
      ]
    : [
        {
          href: "/account/recommended",
          label: t("recommendedJobs"),
          icon: Sparkles,
          featured: true,
        },
        {
          href: "/account/applications",
          label: t("myApplications"),
          icon: FileText,
        },
        { href: "/account/bookmarks", label: t("savedJobs"), icon: Bookmark },
        {
          href: "/account/learning",
          label: hiringCopy(locale)("learn"),
          icon: BadgeCheck,
        },
        {
          href: "/account/saved-searches",
          label: t("savedSearches"),
          icon: BellRing,
        },
        {
          href: "/account/resume-views",
          label: t("resumeViews"),
          icon: Eye,
        },
        {
          href: "/account/collections",
          label: t("collections"),
          icon: Layers,
        },
        {
          href: "/account/verification",
          label: t("verification"),
          icon: BadgeCheck,
        },
        // The only route back to an archived job: archiving hides the card
        // that carries the un-archive button, so without this entry the
        // action had no undo.
        {
          href: "/account/archived",
          label: tarch("title"),
          icon: Archive,
        },
      ];
  // "My plan" appears once subscriptions are switched on (0109).
  const { enabled: plansOn } = await getSubscriptionSettings();
  const sharedItems: Item[] = [
    ...(plansOn
      ? [{ href: "/account/tarif", label: t("tariff"), icon: Gem }]
      : []),
    { href: "/account/messages", label: t("messages"), icon: MessageSquare },
    { href: "/account/notifications", label: t("notifications"), icon: Bell },
    { href: "/account/profile", label: t("editProfile"), icon: UserCog },
    {
      href: "/account/settings",
      label: tset("linkFromAccount"),
      icon: Settings,
    },
  ];
  const items = [...roleItems, ...sharedItems];

  const ts = await getTranslations("account.snapshot");
  const company = isEmployer ? await getMyCompany() : null;
  const [stats, rating] = company
    ? await Promise.all([
        getEmployerStats(company.id),
        getCompanyRating(company.id),
      ])
    : [null, null];
  const [profile, applications, bookmarkIds, resume] = !isEmployer
    ? await Promise.all([
        getMyProfileDetails(),
        getMyApplications(),
        getBookmarkedJobIds(),
        getMyResume(),
      ])
    : [null, null, null, null];
  const seekerName = profile?.fullName || ts("seekerFallback");
  const readiness = resume ? resumeReadiness(resume) : null;
  const trc = await getTranslations("account.resumeCard");

  return (
    <Container className="max-w-4xl py-12">
      {justSignedUp ? (
        <PageEvent name="signup_complete" props={{ role: role ?? null }} />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.02] font-light tracking-[-0.045em]">
          {t("title")}
        </h1>
        <span className="bg-muted text-foreground rounded-full px-3 py-1 text-xs font-semibold">
          {isEmployer ? tn("employer") : tn("seeker")}
        </span>
      </div>
      <p className="text-muted-foreground mt-2 text-sm">
        {t("signedInAs")} <span className="font-medium">{user?.email}</span>
      </p>

      {/* At-a-glance snapshot: the employer's company + numbers, or the
          seeker's identity + activity — role-specific, like everything else
          on this page. */}
      {isEmployer && company ? (
        <div className="border-border bg-card mt-6 rounded-2xl border p-5">
          <div className="flex items-center gap-3">
            {company.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={company.logoUrl}
                alt={company.name}
                width={48}
                height={48}
                className="size-12 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-12 shrink-0 items-center justify-center rounded-lg text-lg font-bold">
                {company.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-foreground flex items-center gap-1 font-semibold">
                <span className="truncate">{company.name}</span>
                {company.isVerified ? (
                  <BadgeCheck className="text-primary-ink size-4 shrink-0" />
                ) : null}
              </p>
              {rating && rating.count > 0 ? (
                <p className="text-muted-foreground text-sm">
                  ⭐ {rating.avg.toFixed(1)} ·{" "}
                  {ts("reviews", { count: rating.count })}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <StatCard label={ts("openJobs")} value={stats?.openJobs ?? 0} />
            <StatCard
              label={ts("applicants")}
              value={stats?.totalApplicants ?? 0}
            />
          </div>
        </div>
      ) : null}

      {isEmployer && !company ? (
        <div className="border-border bg-card mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5">
          <p className="text-muted-foreground text-sm">{ts("noCompanyYet")}</p>
          <Link
            href="/employer/onboarding"
            className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
          >
            {ts("createCompany")}
          </Link>
        </div>
      ) : null}

      {!isEmployer ? (
        <div className="border-border bg-card mt-6 rounded-2xl border p-5">
          <div className="flex items-center gap-3">
            <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-12 shrink-0 items-center justify-center rounded-lg text-lg font-bold">
              {seekerName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-foreground truncate font-semibold">
                {seekerName}
              </p>
              {profile?.headline ? (
                <p className="text-muted-foreground truncate text-sm">
                  {profile.headline}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <StatCard
              label={ts("applications")}
              value={applications?.length ?? 0}
            />
            <StatCard label={t("savedJobs")} value={bookmarkIds?.size ?? 0} />
          </div>
        </div>
      ) : null}

      {/* Résumé readiness — the account page never surfaced the CV builder, so a
          seeker who filled it in couldn't get back to edit it. Now employers can
          see the résumé (applicant page), so nudge the seeker to complete it. */}
      {!isEmployer && readiness ? (
        <div className="border-border bg-card mt-4 rounded-2xl border p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-foreground font-semibold">{trc("title")}</p>
              <p className="text-muted-foreground text-sm">
                {trc("ready", { pct: readiness.pct })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {readiness.done > 0 ? (
                <Link
                  href="/account/resume"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {trc("view")}
                </Link>
              ) : null}
              <Link
                href="/resumes/new"
                className={cn(
                  buttonVariants({
                    variant: readiness.pct >= 100 ? "outline" : "ink",
                    size: "sm",
                  }),
                )}
              >
                {readiness.pct >= 100 ? trc("edit") : trc("build")}
              </Link>
            </div>
          </div>
          <div
            className="bg-muted mt-3 h-2 overflow-hidden rounded-full"
            role="progressbar"
            aria-label={trc("title")}
            aria-valuenow={readiness.pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="bg-ink dark:bg-primary h-full rounded-full transition-all"
              style={{ width: `${readiness.pct}%` }}
            />
          </div>
          <p className="text-muted-foreground mt-2 text-xs">
            {trc("sections", {
              done: readiness.done,
              total: readiness.total,
            })}{" "}
            · {trc("seen")}
          </p>
          {/* Which parts are still empty and why each one is asked, in the
              order the wizard asks them — so the percentage is never a
              riddle. */}
          {readiness.missing.length > 0 ? (
            <div className="mt-4">
              <p className="text-foreground text-sm font-semibold">
                {trc("missingTitle")}
              </p>
              <ul className="mt-2 space-y-1">
                {readiness.missing.map((key) => (
                  <li key={key}>
                    <Link
                      href="/resumes/new"
                      className="hover:bg-muted flex items-center gap-3 rounded-xl p-2 transition-colors"
                    >
                      <span className="border-border size-4 shrink-0 rounded-full border-2" />
                      <span className="min-w-0 flex-1">
                        <span className="text-foreground block text-sm font-medium">
                          {trc(`items.${key}.title`)}
                        </span>
                        <span className="text-muted-foreground block text-xs text-pretty">
                          {trc(`items.${key}.why`)}
                        </span>
                      </span>
                      <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {/* The photo the résumé wizard cannot ask for: it runs guest-first,
              and Storage only accepts a write from the account that owns the
              path. Here the seeker is signed in, so this is the first moment
              the picture can actually be stored. */}
          <AvatarUpload current={profile?.avatarUrl || null} />
        </div>
      ) : null}

      {/* Phones get a list of rows (two columns of tiles left
          "Bildirishnomalar" wider than its tile at 320px); tiles from 400px. */}
      <ul className="mt-8 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 min-[400px]:gap-3 sm:grid-cols-3">
        {items.map(({ href, label, icon: Icon, featured }) => (
          <li key={href}>
            <Link
              href={href}
              className={cn(
                "group flex h-full items-center gap-3 rounded-2xl border p-4 transition-colors min-[400px]:flex-col min-[400px]:items-start min-[400px]:p-5",
                featured
                  ? "border-foreground/20 bg-card hover:border-foreground/40 dark:hover:bg-muted"
                  : "border-border bg-card hover:border-foreground/25 dark:hover:bg-muted",
              )}
            >
              <span
                className={cn(
                  "flex size-10 items-center justify-center rounded-xl",
                  featured
                    ? "bg-ink text-ink-foreground dark:bg-primary dark:text-primary-foreground"
                    : "bg-muted text-foreground dark:group-hover:bg-primary dark:group-hover:text-primary-foreground transition-colors",
                )}
              >
                <Icon className="size-5" />
              </span>
              <span className="text-foreground leading-snug font-semibold [overflow-wrap:break-word]">
                {label}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <form action={signOutAction} className="mt-8">
        <input type="hidden" name="locale" value={locale} />
        <button
          type="submit"
          className={cn(buttonVariants({ variant: "outline", size: "md" }))}
        >
          {t("signOut")}
        </button>
      </form>
    </Container>
  );
}
