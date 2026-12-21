import { Info } from "lucide-react";
import { hiringCopy } from "@/components/hiring/copy";
import { useLocale, useTranslations } from "next-intl";

import type { JobDraft } from "./job-draft";

export const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Digits only, from a possibly-grouped money string ("5 000 000" -> "5000000"). */
export function moneyDigits(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}
/** Group digits with regular spaces as typed: "5000000" -> "5 000 000". */
export function groupMoney(s: string | null | undefined): string {
  const d = moneyDigits(s);
  return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : "";
}

const JOB_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "temporary",
  "internship",
  "rotational",
];
const WORKING_MODELS = ["onsite", "remote", "hybrid"];
const EXPERIENCE = ["entry", "mid", "senior", "lead"];
const SCHEDULES = ["5_2", "6_1", "4_4", "2_2", "custom"];
const PERIODS = ["hour", "day", "week", "month", "year"];

export function Section({
  title,
  subtitle,
  why,
  children,
}: {
  title: string;
  subtitle?: string;
  /** "Why we ask": what this block changes for the vacancy, in one line. */
  why?: string;
  children: React.ReactNode;
}) {
  const tp = useTranslations("employer.post");
  return (
    <section className="border-border bg-card rounded-2xl border p-5">
      <h2 className="text-foreground text-lg font-bold">{title}</h2>
      {subtitle ? (
        <p className="text-muted-foreground mt-0.5 mb-4 text-sm">{subtitle}</p>
      ) : (
        <div className="mb-4" />
      )}
      {why ? (
        <div className="bg-muted mb-4 flex gap-3 rounded-xl p-3 text-sm">
          <Info className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <p className="text-pretty">
            <span className="text-foreground font-semibold">
              {tp("whyLabel")}
            </span>{" "}
            <span className="text-muted-foreground">{why}</span>
          </p>
        </div>
      ) : null}
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Labeled({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-foreground mb-1.5 block text-sm font-medium">
        {label}
        {required ? <span className="text-primary-ink"> *</span> : null}
      </span>
      {children}
    </label>
  );
}

/** Hidden-radio-backed single-select chip row (posts with the form). */
function ChipRadio({
  name,
  options,
  defaultValue = "",
}: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            value={o.value}
            defaultChecked={defaultValue === o.value}
            className="peer sr-only"
          />
          <span className="border-border peer-checked:border-ink peer-checked:bg-ink peer-checked:text-ink-foreground dark:peer-checked:border-foreground dark:peer-checked:bg-foreground dark:peer-checked:text-background hover:border-foreground/25 inline-block rounded-full border px-4 py-2 text-sm font-medium transition-colors">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Check({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="text-foreground flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        value="1"
        defaultChecked={defaultChecked}
        className="size-4"
      />
      {label}
    </label>
  );
}

export function EmploymentFields({ draft: d }: { draft: JobDraft | null }) {
  const h = hiringCopy(useLocale());
  const t = useTranslations("employer");
  const tp = useTranslations("employer.post");
  const tj = useTranslations("jobs");
  return (
    <>
      <Section title={tp("sectionSalary")} why={tp("whySalary")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Labeled label={t("salaryMin")}>
            <input
              name="salaryMin"
              type="text"
              inputMode="numeric"
              defaultValue={groupMoney(d?.salaryMin)}
              onChange={(e) => {
                e.target.value = groupMoney(e.target.value);
              }}
              className={inputClass}
            />
          </Labeled>
          <Labeled label={t("salaryMax")}>
            <input
              name="salaryMax"
              type="text"
              inputMode="numeric"
              defaultValue={groupMoney(d?.salaryMax)}
              onChange={(e) => {
                e.target.value = groupMoney(e.target.value);
              }}
              className={inputClass}
            />
          </Labeled>
          <Labeled label={t("currency")}>
            <select
              name="currency"
              defaultValue={d?.currency ?? "UZS"}
              className={inputClass}
            >
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </select>
          </Labeled>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0"
            name="guaranteed"
            value="1"
            defaultChecked={d?.guaranteed}
          />
          {tp("breakdown")}
        </label>
        <details open={!!d?.shiftStart} className="bg-muted rounded-2xl p-4">
          <summary className="cursor-pointer font-semibold">
            Yolla Smena · {h("shift")}
          </summary>
          <p className="my-3 text-sm">{h("shiftNote")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["shiftStart", "start"],
                ["shiftEnd", "end"],
                ["shiftPayAt", "payment"],
                ["shiftPlaces", "places"],
              ] as const
            ).map(([name, label]) => (
              <Labeled key={name} label={h(label)}>
                <input
                  name={name}
                  className={inputClass}
                  defaultValue={d?.[name]}
                  {...(name === "shiftPlaces"
                    ? { type: "number", min: 1, max: 500 }
                    : { type: "datetime-local" })}
                />
              </Labeled>
            ))}
          </div>
        </details>
        <Labeled label={tp("salaryPeriod")}>
          <select
            name="salaryPeriod"
            defaultValue={d?.salaryPeriod ?? "month"}
            className={inputClass}
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {tp(`period.${p}`)}
              </option>
            ))}
          </select>
        </Labeled>
        {/* This form never asked, but `salary_gross` defaults to true in
                the DB — so every web-posted vacancy told candidates the figure
                was before tax, whether or not it was. Defaults to take-home:
                that is what a blue-collar wage is actually quoted in here. */}
        <Labeled label={tj("salaryBasis")}>
          <ChipRadio
            name="salaryGross"
            defaultValue={d?.salaryGross ?? "0"}
            options={[
              { value: "0", label: tj("net") },
              { value: "1", label: tj("gross") },
            ]}
          />
        </Labeled>
      </Section>

      <Section
        title={tp("sectionEmployment")}
        subtitle={tp("sectionEmploymentSub")}
        why={tp("whyEmployment")}
      >
        <Labeled label={tj("jobType")}>
          <ChipRadio
            name="jobType"
            defaultValue={d?.jobType}
            options={JOB_TYPES.map((v) => ({
              value: v,
              label: tj(`type.${v}`),
            }))}
          />
        </Labeled>
        <Labeled label={tj("workingModel")}>
          <ChipRadio
            name="workingModel"
            defaultValue={d?.workingModel}
            options={WORKING_MODELS.map((v) => ({
              value: v,
              label: tj(`model.${v}`),
            }))}
          />
        </Labeled>
        <Labeled label={t("experience")}>
          <ChipRadio
            name="experienceLevel"
            defaultValue={d?.experienceLevel}
            options={EXPERIENCE.map((v) => ({
              value: v,
              label: t(`exp.${v}`),
            }))}
          />
        </Labeled>
        <Labeled label={tp("schedule")}>
          <ChipRadio
            name="schedulePattern"
            defaultValue={d?.schedulePattern}
            options={SCHEDULES.map((v) => ({
              value: v,
              label: tp(`sched.${v}`),
            }))}
          />
        </Labeled>
        <Check
          name="nightShift"
          label={tp("nightShift")}
          defaultChecked={d?.nightShift}
        />
      </Section>
    </>
  );
}
