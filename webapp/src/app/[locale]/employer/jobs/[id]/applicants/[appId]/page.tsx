import { Sparkles } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";

import { RequirementMatchCard } from "@/components/employer/requirement-match-card";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { requireEmployer } from "@/lib/auth/require-employer";
import { getApplicantResume } from "@/lib/data/applicant-resume";
import { getApplicantForJob } from "@/lib/data/employer-applicants";
import { getJobById } from "@/lib/data/jobs";
import { logResumeView } from "@/lib/data/resume-views";
import { groupNumber } from "@/lib/format";
import { requirementMatch } from "@/lib/requirement-match";

// This page contains private applicant data and must never be shared via a cache.
export const dynamic = "force-dynamic";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-foreground text-lg font-bold">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function yearRange(
  start: number | null,
  end: number | null,
  isCurrent: boolean,
  present: string,
) {
  if (!start) return "";
  if (isCurrent) return `${start} — ${present}`;
  return end ? `${start} — ${end}` : String(start);
}

export default async function ApplicantPage({
  params,
}: {
  params: Promise<{ locale: string; id: string; appId: string }>;
}) {
  const { locale, id, appId } = await params;
  setRequestLocale(locale);
  await requireEmployer(locale);
  const t = await getTranslations("employer");
  const tr = await getTranslations("resume");
  const application = await getApplicantForJob(id, appId);
  // RLS intentionally makes an inaccessible application indistinguishable from a missing one.
  if (!application) notFound();
  const [resume, job] = await Promise.all([
    getApplicantResume(application.applicantId),
    getJobById(id),
    logResumeView(application.applicantId),
  ]);
  const match = job
    ? requirementMatch(job, {
        skills: resume.skills,
        languages: resume.languages,
        desiredPayMin: resume.desiredPayMin,
        desiredPayCurrency: resume.desiredPayCurrency,
      })
    : null;
  const hasDetails = Boolean(
    resume.summary ||
    resume.experiences.length ||
    resume.educations.length ||
    resume.certificates.length ||
    resume.skills.length ||
    Object.keys(resume.languages).length,
  );
  const metadata = [
    resume.experienceLevel && tr.has(`exp.${resume.experienceLevel}`)
      ? tr(`exp.${resume.experienceLevel}`)
      : "",
    resume.desiredPayMin != null
      ? `${groupNumber(resume.desiredPayMin)} ${resume.desiredPayCurrency}`
      : "",
    application.city ?? "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Container className="py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <Link
          href={`/employer/jobs/${id}/applicants`}
          className="text-primary-ink inline-flex text-sm font-medium hover:underline"
        >
          ← {t("backToApplicants")}
        </Link>
        <div>
          <h1 className="text-foreground text-[clamp(2rem,4vw,3rem)] leading-[1.04] font-light tracking-[-0.045em]">
            {application.name}
          </h1>
          {metadata ? (
            <p className="text-muted-foreground mt-1">{metadata}</p>
          ) : null}
        </div>
        {match ? <RequirementMatchCard match={match} /> : null}
        {!hasDetails ? (
          <p className="text-muted-foreground">{t("noResumeYet")}</p>
        ) : null}
        {resume.summary ? (
          <Section title={t("aboutMe")}>
            {resume.summaryAiGenerated ? (
              <span className="border-primary/40 text-muted-foreground mb-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">
                <Sparkles className="size-3" aria-hidden /> {t("aiAssisted")}
              </span>
            ) : null}
            <p className="text-foreground text-sm whitespace-pre-wrap">
              {resume.summary}
            </p>
          </Section>
        ) : null}
        {resume.experiences.length ? (
          <Section title={t("workExperience")}>
            <ul className="space-y-6">
              {resume.experiences.map((e, i) => (
                <li key={i} className="border-border border-l-2 pl-4">
                  <p className="text-foreground font-semibold">{e.title}</p>
                  <p className="text-muted-foreground text-sm">
                    {[
                      e.companyName,
                      yearRange(
                        e.startYear,
                        e.endYear,
                        e.isCurrent,
                        t("present"),
                      ),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {e.description ? (
                    <p className="text-foreground mt-2 text-sm whitespace-pre-wrap">
                      {e.description}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {resume.educations.length ? (
          <Section title={t("educationTitle")}>
            <ul className="space-y-6">
              {resume.educations.map((e, i) => (
                <li key={i} className="border-border border-l-2 pl-4">
                  <p className="text-foreground font-semibold">{e.degree}</p>
                  <p className="text-muted-foreground text-sm">
                    {[
                      e.school,
                      yearRange(
                        e.startYear,
                        e.endYear,
                        e.isCurrent,
                        t("present"),
                      ),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {e.field ? (
                    <p className="text-muted-foreground mt-1 text-sm">
                      {e.field}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {resume.certificates.length ? (
          <Section title={t("certificates")}>
            <ul className="space-y-4">
              {resume.certificates.map((c, i) => (
                <li key={i} className="border-border border-l-2 pl-4">
                  <p className="text-foreground font-semibold">{c.name}</p>
                  <p className="text-muted-foreground text-sm">
                    {[
                      c.issuer,
                      c.issuedYear ? `${t("issued")}: ${c.issuedYear}` : "",
                      c.expiryYear ? `${t("expires")}: ${c.expiryYear}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {c.fileUrl ? (
                    <a
                      href={c.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-ink text-sm font-medium hover:underline"
                    >
                      {t("openCertificate")}
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {Object.keys(resume.languages).length ? (
          <Section title={t("languages")}>
            <ul className="flex flex-wrap gap-2">
              {Object.entries(resume.languages).map(([code, level]) => (
                <li
                  key={code}
                  className="bg-accent text-foreground rounded-lg px-3 py-1 text-sm font-medium"
                >
                  {tr.has(`lang.${code}`) ? tr(`lang.${code}`) : code}:{" "}
                  {tr.has(`level.${level}`) ? tr(`level.${level}`) : level}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {resume.skills.length ? (
          <Section title={t("skills")}>
            <ul className="flex flex-wrap gap-2">
              {resume.skills.map((skill, i) => (
                <li
                  key={`${skill}-${i}`}
                  className="bg-accent text-foreground rounded-lg px-3 py-1 text-sm font-medium"
                >
                  {skill}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
    </Container>
  );
}
