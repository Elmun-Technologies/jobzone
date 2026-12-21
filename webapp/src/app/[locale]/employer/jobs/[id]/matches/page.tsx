import { BadgeCheck, MapPin, Sparkles, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { MessageButton } from "@/components/chat/message-button";
import { InviteButton } from "@/components/employer/invite-button";
import { LocalAreaPicker } from "@/components/geo/local-area-picker";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { requireEmployer } from "@/lib/auth/require-employer";
import {
  getJobTitleAndCompany,
  getRecommendedCandidates,
} from "@/lib/data/employer-applicants";
import { getMyCompany } from "@/lib/data/employer";
import {
  getEmployerQuota,
  getShortlist,
  type Allowance,
} from "@/lib/data/employer-plan";
import { areaLabel } from "@/lib/employer-hunt";
import { readLocalArea } from "@/lib/local-area-server";
import { EMPLOYER_PLANS_HREF } from "@/lib/plan-limit";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const LISTS = ["all", "vetted", "verified"] as const;
type List = (typeof LISTS)[number];

// Auth/session-dependent, per-request. Without this the page can be
// full-route-cached (getCurrentUser swallows cookies() so Next never sees
// the dynamic signal) and one visitor's render could be served to another.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "employer" });
  return { title: t("recommendedCandidates"), robots: { index: false } };
}

export default async function JobMatchesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ list?: string }>;
}) {
  const { locale, id } = await params;
  const listParam = (await searchParams).list;
  const list: List = LISTS.includes(listParam as List)
    ? (listParam as List)
    : "all";
  setRequestLocale(locale);
  await requireEmployer(locale);

  // Verify ownership before fetching recommendations, so missing jobs still
  // produce a 404 even if the recommendation service is unavailable.
  const [company, job] = await Promise.all([
    getMyCompany(),
    getJobTitleAndCompany(id),
  ]);
  if (!company) redirect(`/${locale}/employer/onboarding`);
  if (!job || job.companyId !== company.id) notFound();
  const t = await getTranslations("employer");
  if (!job.canHunt) {
    return (
      <Container className="max-w-3xl py-10">
        <EmptyState
          headingLevel={1}
          icon={<Users />}
          title={job.title}
          description={t("hunt.openOnly")}
          action={
            <Link
              href="/employer/jobs"
              className="text-primary-ink font-medium hover:underline"
            >
              {t("myJobs")} →
            </Link>
          }
        />
      </Container>
    );
  }
  // A saved employer area is only a fallback. No candidate coordinates
  // are needed, and no employer coordinates go to the matching RPC.
  const area = list === "all" && !job.workplace ? await readLocalArea() : null;
  const target = job.workplace ?? areaLabel(area?.region, area?.district);
  // The plan's shortlists (0118) retain their own eligibility and ranking;
  // null = the plan does not include the chosen list.
  const [all, shortlist, quota] = await Promise.all([
    list === "all"
      ? getRecommendedCandidates(
          id,
          area ? { region: area.region, district: area.district } : null,
        )
      : Promise.resolve([]),
    list === "all"
      ? Promise.resolve(null)
      : getShortlist(id, list === "verified"),
    getEmployerQuota(),
  ]);
  const locked = list !== "all" && shortlist === null;
  const candidates = list === "all" ? all : (shortlist ?? []);
  // A line per limited allowance; nothing while the plan has no limit
  // (or subscriptions are off).
  const limited = (
    [
      ["quotaInvites", quota.invites],
      ["quotaContacts", quota.contacts],
    ] as const
  ).filter(
    (x): x is readonly [(typeof x)[0], Allowance & { quota: number }] =>
      x[1].quota !== null,
  );

  const chipClass =
    "bg-muted text-foreground rounded-full px-2.5 py-1 text-xs font-medium";

  return (
    <Container className="max-w-3xl py-10">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link
          href={`/employer/jobs/${id}/applicants`}
          className="text-muted-foreground hover:text-foreground"
        >
          ← {t("backToApplicants")}
        </Link>
        <Link
          href="/employer/candidates"
          className="text-primary-ink font-medium hover:underline"
        >
          {t("hunt.changeJob")}
        </Link>
      </div>
      <h1 className="text-foreground mt-5 flex items-center gap-2 text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        <Sparkles className="text-primary-ink size-6 shrink-0" aria-hidden />
        {t("recommendedCandidates")}
      </h1>
      <section className="border-border bg-card mt-5 rounded-3xl border p-5">
        <h2 className="text-foreground text-xl font-semibold tracking-tight wrap-anywhere">
          {job.title}
        </h2>
        {target && (
          <p className="text-foreground mt-2 flex items-center gap-2 text-sm">
            <MapPin aria-hidden className="text-primary-ink size-4 shrink-0" />
            <span>
              {t(job.workplace ? "hunt.workplace" : "hunt.selectedArea")} ·{" "}
              <strong>{target}</strong>
            </span>
          </p>
        )}
        {list === "all" && (
          <>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {t(target ? "hunt.ranking" : "hunt.areaPrompt")}
            </p>
            {!job.workplace && (
              <div className="mt-3">
                <LocalAreaPicker />
              </div>
            )}
          </>
        )}
      </section>
      {limited.length > 0 ? (
        <div className="border-border bg-card mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-3 text-sm">
          {limited.map(([key, a]) => (
            <span
              key={key}
              className={
                a.used >= a.quota
                  ? "text-destructive font-medium"
                  : "text-foreground"
              }
            >
              {t(key, { used: a.used, quota: a.quota })}
            </span>
          ))}
          <Link
            href={EMPLOYER_PLANS_HREF}
            className="text-primary-ink ms-auto font-medium hover:underline"
          >
            {t("quotaMore")} →
          </Link>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-2" role="tablist">
        {LISTS.map((key) => (
          <Link
            key={key}
            role="tab"
            aria-selected={list === key}
            href={
              key === "all"
                ? `/employer/jobs/${id}/matches`
                : `/employer/jobs/${id}/matches?list=${key}`
            }
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
              list === key
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border bg-card text-foreground hover:border-primary",
            )}
          >
            {t(
              key === "all"
                ? "listAll"
                : key === "vetted"
                  ? "listVetted"
                  : "listVerified",
            )}
          </Link>
        ))}
      </div>
      {list !== "all" && !locked ? (
        <p className="text-muted-foreground mt-2 text-sm">
          {t(list === "vetted" ? "listVettedHint" : "listVerifiedHint")}
        </p>
      ) : null}

      {locked ? (
        <div className="mt-8">
          <EmptyState
            icon={<Users />}
            title={t("listLocked")}
            action={
              <Link
                href={EMPLOYER_PLANS_HREF}
                className="text-primary-ink text-sm font-medium hover:underline"
              >
                {t("planCta")} →
              </Link>
            }
          />
        </div>
      ) : candidates.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={<Users />}
            title={t(list === "all" ? "hunt.empty" : "noMatches")}
            description={t(list === "all" ? "hunt.emptyHint" : "noMatchesHint")}
            action={
              <Link
                href="/employer/candidates"
                className="text-primary-ink text-sm font-medium hover:underline"
              >
                {t("hunt.changeJob")} →
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-8 space-y-4">
          {candidates.map((c) => {
            const desired = areaLabel(c.desiredRegion, c.desiredDistrict);
            return (
              <li
                key={c.id}
                className="border-border bg-card rounded-2xl border p-4 sm:p-5"
              >
                <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                  <div className="flex w-full min-w-0 gap-3 sm:flex-1">
                    {c.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.avatarUrl}
                        alt={c.name}
                        width={44}
                        height={44}
                        className="size-11 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-11 shrink-0 items-center justify-center rounded-full font-bold">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-foreground flex items-center gap-1 font-semibold">
                        <span className="truncate">{c.name}</span>
                        {c.workerVerified ? (
                          <BadgeCheck
                            role="img"
                            aria-label={t("hunt.verified")}
                            className="text-primary-ink size-4 shrink-0"
                          />
                        ) : null}
                      </p>
                      {c.headline ? (
                        <p className="text-muted-foreground truncate text-sm">
                          {c.headline}
                        </p>
                      ) : null}
                      {desired || c.city ? (
                        <p className="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm wrap-anywhere">
                          <MapPin aria-hidden className="size-3.5 shrink-0" />
                          {desired
                            ? t("hunt.preferred", { area: desired })
                            : c.city}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-end">
                    <InviteButton jobId={id} candidateId={c.id} />
                    <MessageButton profileId={c.id} />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {c.locationLevel ? (
                    <span className="bg-accent text-accent-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold">
                      <MapPin className="size-3.5" aria-hidden />
                      {t(
                        c.locationLevel === 2
                          ? "hunt.sameLocality"
                          : "hunt.sameRegion",
                      )}
                    </span>
                  ) : c.sameCity ? (
                    <span className={chipClass}>{t("matchSameCity")}</span>
                  ) : null}
                  {c.roleMatch ? (
                    <span className={chipClass}>{t("matchRole")}</span>
                  ) : null}
                  {c.skillsMatched > 0 ? (
                    <span className={chipClass}>
                      {t("matchSkills", { count: c.skillsMatched })}
                    </span>
                  ) : null}
                  {c.availability && (
                    <span className={chipClass}>
                      {t(`hunt.availability.${c.availability}`)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}
