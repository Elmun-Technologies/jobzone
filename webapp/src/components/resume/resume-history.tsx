import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { SuggestInput } from "@/components/ui/suggest-input";
import type {
  CertificateEntry,
  EducationEntry,
  ExperienceEntry,
} from "@/lib/data/resume-draft";
import { suggestProfessions } from "@/lib/professions";

export const inputClass =
  "border-border bg-card text-foreground focus:ring-ring focus:border-foreground/40 block w-full rounded-lg border px-3 py-2 text-sm outline-none transition-all focus:ring-1";

const EMPTY_EDU: EducationEntry = {
  institution: "",
  degree: "",
  field: "",
  startYear: null,
  endYear: null,
  current: false,
};

const EMPTY_EXP: ExperienceEntry = {
  title: "",
  companyName: "",
  description: "",
  startYear: null,
  startMonth: null,
  endYear: null,
  endMonth: null,
  current: false,
};

const EMPTY_CERT: CertificateEntry = {
  name: "",
  organization: "",
  issuedYear: null,
  expiryYear: null,
};

function YearSelect({
  value,
  onChange,
  label,
  hint,
  futureYears = 0,
  className,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  hint?: string;
  futureYears?: number;
  className?: string;
}) {
  const maxYear = new Date().getFullYear() + futureYears;
  const years = Array.from({ length: 60 + futureYears }, (_, i) => maxYear - i);
  const id = useId();
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="text-muted-foreground mb-1 block text-xs font-medium"
      >
        {label}
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value ? Number(e.target.value) : null)
        }
        className={inputClass}
      >
        <option value="">{hint || "—"}</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

interface EditorProps<T> {
  entries: T[];
  onChange: (entries: T[]) => void;
}

/** The three editors update only their own array in the shared wizard draft. */
function entryActions<T>(
  entries: T[],
  onChange: (entries: T[]) => void,
  empty: T,
) {
  function set<K extends keyof T>(i: number, key: K, value: T[K]) {
    onChange(
      entries.map((entry, index) =>
        index === i ? { ...entry, [key]: value } : entry,
      ),
    );
  }
  return {
    add: () => onChange([...entries, { ...empty }]),
    remove: (i: number) => onChange(entries.filter((_, index) => index !== i)),
    set,
  };
}

export function WorkHistory({
  entries,
  onChange,
}: EditorProps<ExperienceEntry>) {
  const t = useTranslations("resume");
  const uid = useId();
  const {
    add: addExp,
    remove: removeExp,
    set: setExp,
  } = entryActions(entries, onChange, EMPTY_EXP);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-foreground text-sm font-semibold">
            {t("workHistory")}
          </h2>
          <p className="text-muted-foreground text-xs">
            {t("workHistoryNudge")}
          </p>
        </div>
        <button
          type="button"
          onClick={addExp}
          className="text-primary-ink flex shrink-0 items-center gap-1 text-xs font-bold hover:underline"
        >
          <Plus className="size-3" />
          {t("addJob")}
        </button>
      </div>

      {entries.map((exp, i) => (
        <div
          key={exp.id ?? `exp-${i}`}
          className="border-border bg-card relative space-y-4 rounded-2xl border p-4"
        >
          <button
            type="button"
            onClick={() => removeExp(i)}
            aria-label={t("remove")}
            className="text-muted-foreground hover:text-destructive absolute top-2 right-2 p-1 transition-colors"
          >
            <Trash2 className="size-4" />
          </button>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${uid}-exp-title-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("jobPosition")}
              </label>
              <SuggestInput
                id={`${uid}-exp-title-${i}`}
                value={exp.title}
                onValueChange={(v) => setExp(i, "title", v)}
                suggest={suggestProfessions}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-exp-company-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("company")}
              </label>
              <input
                id={`${uid}-exp-company-${i}`}
                type="text"
                value={exp.companyName}
                onChange={(e) => setExp(i, "companyName", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <YearSelect
              label={t("startYear")}
              value={exp.startYear}
              onChange={(v) => setExp(i, "startYear", v)}
            />
            {!exp.current && (
              <YearSelect
                label={t("endYear")}
                value={exp.endYear}
                onChange={(v) => setExp(i, "endYear", v)}
              />
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`${uid}-exp-current-${i}`}
              checked={exp.current}
              onChange={(e) => setExp(i, "current", e.target.checked)}
              className="accent-ink focus:ring-ring size-4 rounded border-gray-300"
            />
            <label
              htmlFor={`${uid}-exp-current-${i}`}
              className="text-muted-foreground text-xs font-medium"
            >
              {t("currentlyWorking")}
            </label>
          </div>
          <textarea
            value={exp.description}
            onChange={(e) => setExp(i, "description", e.target.value)}
            placeholder={t("jobDutiesHint")}
            rows={2}
            className={inputClass}
          />
        </div>
      ))}
    </div>
  );
}

export function EducationHistory({
  entries,
  onChange,
}: EditorProps<EducationEntry>) {
  const t = useTranslations("resume");
  const uid = useId();
  const {
    add: addEdu,
    remove: removeEdu,
    set: setEdu,
  } = entryActions(entries, onChange, EMPTY_EDU);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-foreground text-sm font-semibold">
          {t("education")}
        </h2>
        <button
          type="button"
          onClick={addEdu}
          className="text-primary-ink flex items-center gap-1 text-xs font-bold hover:underline"
        >
          <Plus className="size-3" />
          {t("addEducation")}
        </button>
      </div>

      {entries.map((edu, i) => (
        <div
          key={edu.id ?? `edu-${i}`}
          className="border-border bg-card relative space-y-4 rounded-2xl border p-4"
        >
          <button
            type="button"
            onClick={() => removeEdu(i)}
            aria-label={t("remove")}
            className="text-muted-foreground hover:text-destructive absolute top-2 right-2 p-1 transition-colors"
          >
            <Trash2 className="size-4" />
          </button>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor={`${uid}-edu-school-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("school")}
              </label>
              <input
                id={`${uid}-edu-school-${i}`}
                type="text"
                value={edu.institution}
                onChange={(e) => setEdu(i, "institution", e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-edu-degree-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("degree")}
              </label>
              <input
                id={`${uid}-edu-degree-${i}`}
                type="text"
                value={edu.degree}
                onChange={(e) => setEdu(i, "degree", e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-edu-field-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("field")}
              </label>
              <input
                id={`${uid}-edu-field-${i}`}
                type="text"
                value={edu.field}
                onChange={(e) => setEdu(i, "field", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <YearSelect
              label={t("startYear")}
              value={edu.startYear}
              onChange={(v) => setEdu(i, "startYear", v)}
            />
            {!edu.current && (
              <YearSelect
                label={t("endYear")}
                value={edu.endYear}
                onChange={(v) => setEdu(i, "endYear", v)}
              />
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`${uid}-edu-current-${i}`}
              checked={edu.current === true}
              onChange={(e) => setEdu(i, "current", e.target.checked)}
              className="accent-ink focus:ring-ring size-4 rounded border-gray-300"
            />
            <label
              htmlFor={`${uid}-edu-current-${i}`}
              className="text-muted-foreground text-xs font-medium"
            >
              {t("studying")}
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Certificates({
  entries,
  onChange,
}: EditorProps<CertificateEntry>) {
  const t = useTranslations("resume");
  const uid = useId();
  const {
    add: addCert,
    remove: removeCert,
    set: setCert,
  } = entryActions(entries, onChange, EMPTY_CERT);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-foreground text-sm font-semibold">
          {t("certificates")}
        </h2>
        <button
          type="button"
          onClick={addCert}
          className="text-primary-ink flex items-center gap-1 text-xs font-bold hover:underline"
        >
          <Plus className="size-3" />
          {t("addCertificate")}
        </button>
      </div>

      {entries.map((cert, i) => (
        <div
          key={cert.id ?? `cert-${i}`}
          className="border-border bg-card relative space-y-4 rounded-2xl border p-4"
        >
          <button
            type="button"
            onClick={() => removeCert(i)}
            aria-label={t("remove")}
            className="text-muted-foreground hover:text-destructive absolute top-2 right-2 p-1 transition-colors"
          >
            <Trash2 className="size-4" />
          </button>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${uid}-cert-name-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("certName")}
              </label>
              <input
                id={`${uid}-cert-name-${i}`}
                type="text"
                value={cert.name}
                onChange={(e) => setCert(i, "name", e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-cert-org-${i}`}
                className="text-muted-foreground mb-1 block text-xs font-medium"
              >
                {t("issuer")}
              </label>
              <input
                id={`${uid}-cert-org-${i}`}
                type="text"
                value={cert.organization}
                onChange={(e) => setCert(i, "organization", e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <YearSelect
              label={t("issuedYear")}
              value={cert.issuedYear}
              onChange={(v) => setCert(i, "issuedYear", v)}
            />
            <YearSelect
              label={t("expiryYear")}
              hint={t("expiryHint")}
              futureYears={15}
              value={cert.expiryYear}
              onChange={(v) => setCert(i, "expiryYear", v)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
