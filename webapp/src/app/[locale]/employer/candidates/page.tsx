import { Users } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ApplicationStatusPill } from "@/components/employer/application-status-pill";
import { CandidateVacancies } from "@/components/employer/candidate-vacancies";
import { PriorityBadge } from "@/components/employer/priority-badge";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getMyCompany } from "@/lib/data/employer";
import { getCandidateHub } from "@/lib/data/employer-applicants";
import { requireEmployer } from "@/lib/auth/require-employer";
import { formatDate } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("candidates"), robots: { index: false } };
}

// Auth-gated, per-employer page (reads the session via requireEmployer). Render
// per request — getCurrentUser()'s try/catch swallows the cookies() dynamic
// signal, so without this Next.js would prerender one shared, logged-out copy.
export const dynamic = "force-dynamic";

export default async function CandidatesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);

  const company = await getMyCompany();
  if (!company) redirect(`/${locale}/employer/onboarding`);

  const t = await getTranslations("employer.candidates");
  const ts = await getTranslations("applications.status");
  const hunt = await getTranslations("employer.hunt");
  const { candidates, vacancies } = await getCandidateHub(company.id);

  return (
    <Container className="max-w-3xl py-10">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
          {t("title")}
        </h1>
        <Link
          href="/employer/jobs"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          {t("myJobs")}
        </Link>
      </div>

      <CandidateVacancies vacancies={vacancies} />
      <h2 className="text-foreground mb-4 text-xl font-semibold tracking-tight">
        {hunt("applications")}
      </h2>
      {candidates.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={t("empty")}
          description={t("emptyHint")}
        />
      ) : (
        <ul className="space-y-3">
          {candidates.map((c) => (
            <li key={c.applicationId}>
              <Link
                href={`/employer/jobs/${c.jobId}/applicants/${c.applicationId}`}
                className="border-border bg-card hover:border-foreground/25 flex items-center gap-3 rounded-xl border p-4 transition-colors"
              >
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
                  <div className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-full text-base font-bold">
                    {c.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-foreground truncate font-semibold">
                    {c.name}
                  </p>
                  {c.priority ? <PriorityBadge /> : null}
                  <p className="text-muted-foreground truncate text-sm">
                    {c.headline ? `${c.headline} · ` : ""}
                    {t("appliedTo", { job: c.jobTitle })}
                  </p>
                  {c.appliedAt ? (
                    <p className="text-muted-foreground text-xs">
                      {formatDate(c.appliedAt)}
                    </p>
                  ) : null}
                </div>
                <ApplicationStatusPill
                  status={c.status}
                  label={ts.has(c.status) ? ts(c.status) : c.status}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
