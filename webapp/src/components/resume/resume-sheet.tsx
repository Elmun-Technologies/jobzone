import { useLocale, useTranslations } from "next-intl";

import type { ResumeDraft } from "@/lib/data/resume-draft";
import { groupNumber, uzsLabel } from "@/lib/format";
import { workedMonths } from "@/lib/resume-agent";
import { formatNational, nationalDigits } from "@/lib/uz-phone";
import { cn } from "@/lib/utils";

const LANG_CODES = new Set(["uz", "ru", "en", "tr", "tg"]);
const LEVELS = ["a1_a2", "b1_b2", "c1_c2", "native"];

/**
 * A résumé in Yolla's own form: what the person can do comes first, on one
 * sheet that is white in both themes and prints as it looks. The same sheet is
 * the agent's live preview and the page the seeker saves as a PDF.
 */
export function ResumeSheet({
  draft,
  print = false,
  className,
}: {
  draft: ResumeDraft;
  /** The page's printable sheet: everything else is left out of the PDF. */
  print?: boolean;
  className?: string;
}) {
  const t = useTranslations("resume");
  const locale = useLocale();
  const positions = draft.positions.filter((p) => p.trim());
  const work = draft.experiences.filter((e) => e.title.trim());
  const study = draft.educations.filter((e) => e.institution.trim());
  const certs = draft.certificates.filter((c) => c.name.trim());
  const skills = draft.skills ?? [];
  const languages = Object.entries(draft.languages).filter(([, level]) =>
    LEVELS.includes(level),
  );
  const months = workedMonths(work);
  const pay = Number(draft.expectedSalary.replace(/\s+/g, ""));

  const experience =
    months !== null
      ? [
          months >= 12
            ? t("sheet.totalYears", { years: Math.floor(months / 12) })
            : null,
          months % 12 ? t("sheet.totalMonths", { months: months % 12 }) : null,
        ]
          .filter(Boolean)
          .join(" ")
      : draft.experienceLevel
        ? t(`exp.${draft.experienceLevel}`)
        : "";
  const facts = [
    { label: t("sheet.experience"), value: experience },
    {
      label: t("sheet.region"),
      value: [draft.city, draft.region].filter(Boolean).join(", "),
    },
    {
      label: t("sheet.pay"),
      value:
        pay > 0
          ? t("sheet.payFrom", {
              amount: `${groupNumber(pay)} ${draft.currency === "USD" ? "USD" : uzsLabel(locale)}`,
            })
          : "",
    },
    {
      label: t("phone"),
      value: draft.phone
        ? `+998 ${formatNational(nationalDigits(draft.phone))}`
        : "",
    },
  ].filter((f) => f.value);

  return (
    <article
      {...(print ? { "data-print-sheet": true } : {})}
      className={cn(
        "overflow-hidden rounded-2xl bg-white text-[#0a0a0a] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_12px_40px_-12px_rgb(0_0_0/0.25)] [print-color-adjust:exact]",
        className,
      )}
    >
      <div className="bg-[#0a0a0a] px-6 pt-7 pb-6 text-[#f4f4f1] sm:px-9">
        <p className="text-[clamp(1.5rem,5vw,2.25rem)] leading-[1.08] font-light tracking-[-0.04em] text-balance break-words">
          {draft.fullName.trim() || positions[0] || t("sheet.title")}
        </p>
        {positions.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {positions.map((p) => (
              <li
                key={p}
                className="rounded-full bg-[#c7fb00] px-3 py-1 text-sm font-semibold break-words text-[#0a0a0a]"
              >
                {p}
              </li>
            ))}
          </ul>
        ) : null}
        {facts.length > 0 ? (
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
            {facts.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-xs text-[#a1a1a6]">{f.label}</dt>
                <dd className="mt-0.5 text-sm font-medium break-words">
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <div className="space-y-7 px-6 py-7 sm:px-9">
        {draft.summary.trim() ? (
          <Section title={t("sheet.about")}>
            <p className="text-[0.95rem] leading-relaxed text-pretty break-words whitespace-pre-line">
              {draft.summary.trim()}
            </p>
          </Section>
        ) : null}

        {skills.length > 0 ? (
          <Section title={t("sheet.canDo")}>
            <ul className="flex flex-wrap gap-1.5">
              {skills.map((s) => (
                <li
                  key={s}
                  className="max-w-full rounded-lg bg-[#f1f1ec] px-2.5 py-1 text-sm break-words"
                >
                  {s}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {work.length > 0 ? (
          <Section title={t("sheet.work")}>
            <ol className="space-y-5">
              {work.map((e, i) => (
                <Entry
                  key={e.id ?? i}
                  period={period(
                    e.startYear,
                    e.current ? t("sheet.now") : e.endYear,
                  )}
                  title={e.title}
                  place={e.companyName}
                >
                  <Lines text={e.description} />
                </Entry>
              ))}
            </ol>
          </Section>
        ) : null}

        {study.length > 0 ? (
          <Section title={t("sheet.study")}>
            <ol className="space-y-4">
              {study.map((e, i) => (
                <Entry
                  key={e.id ?? i}
                  period={period(
                    e.startYear,
                    e.current ? t("sheet.now") : e.endYear,
                  )}
                  title={e.institution}
                  place={[e.degree, e.field].filter(Boolean).join(", ")}
                />
              ))}
            </ol>
          </Section>
        ) : null}

        {certs.length > 0 ? (
          <Section title={t("sheet.certs")}>
            <ul className="space-y-1.5 text-sm">
              {certs.map((c, i) => (
                <li key={c.id ?? i} className="break-words">
                  <span className="font-medium">{c.name}</span>
                  {[c.organization, c.issuedYear].filter(Boolean).length > 0
                    ? ` · ${[c.organization, c.issuedYear].filter(Boolean).join(", ")}`
                    : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {languages.length > 0 ? (
          <Section title={t("sheet.langs")}>
            <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
              {languages.map(([code, level]) => (
                <li key={code} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate">
                    {LANG_CODES.has(code) ? t(`lang.${code}`) : code}
                  </span>
                  <span className="text-[#5c5c60]">{t(`level.${level}`)}</span>
                  <span aria-hidden className="flex gap-0.5">
                    {LEVELS.map((l, i) => (
                      <span
                        key={l}
                        className={cn(
                          "h-3 w-1.5 rounded-[2px]",
                          i <= LEVELS.indexOf(level)
                            ? "bg-[#0a0a0a]"
                            : "bg-[#dcdcd6]",
                        )}
                      />
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
      <p className="border-t border-[#ecece6] px-6 py-3 text-xs text-[#6b6b70] sm:px-9">
        {t("sheet.madeOn")}
      </p>
    </article>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2.5 text-sm font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Entry({
  period,
  title,
  place,
  children,
}: {
  period: string;
  title: string;
  place: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="break-inside-avoid sm:grid sm:grid-cols-[7.5rem_1fr] sm:gap-4">
      <p className="text-sm text-[#5c5c60] tabular-nums">{period}</p>
      <div className="min-w-0">
        <p className="font-semibold break-words">{title}</p>
        {place ? (
          <p className="text-sm break-words text-[#5c5c60]">{place}</p>
        ) : null}
        {children}
      </div>
    </li>
  );
}

function period(from: number | null, to: number | string | null): string {
  if (from && to && from !== to) return `${from} – ${to}`;
  return String(from ?? to ?? "");
}

/** "• a\n• b" as a list, anything else as it was written. */
function Lines({ text }: { text: string }) {
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^\s*[•*–-]\s*/, "").trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  if (lines.length === 1)
    return (
      <p className="mt-1.5 text-sm leading-relaxed break-words">{lines[0]}</p>
    );
  return (
    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-relaxed marker:text-[#a1a1a6]">
      {lines.map((l, i) => (
        <li key={i} className="break-words">
          {l}
        </li>
      ))}
    </ul>
  );
}
