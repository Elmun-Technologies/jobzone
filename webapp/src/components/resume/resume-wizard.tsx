"use client";

import {
  AlertTriangle,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { buttonVariants } from "@/components/ui/button";
import { SuggestInput } from "@/components/ui/suggest-input";
import { UzPhoneInput } from "@/components/ui/uz-phone-input";
import { generateResumeSummary } from "@/lib/actions/ai-resume";
import { saveResume } from "@/lib/actions/resume";
import { safeNext } from "@/lib/auth/safe-next";
import {
  EMPTY_RESUME,
  type CertificateEntry,
  type EducationEntry,
  type ExperienceEntry,
  type ResumeDraft,
} from "@/lib/data/resume-draft";
import { registerDraftCapture } from "@/lib/draft-stash";
import { suggestProfessions } from "@/lib/professions";
import { cn } from "@/lib/utils";
import { districtsFor } from "@/lib/uz-districts";
import { isCompleteUzPhone } from "@/lib/uz-phone";
import { UZ_REGIONS } from "@/lib/uz-regions";

const inputClass =
  "border-border bg-card text-foreground focus:ring-ring focus:border-foreground/40 block w-full rounded-lg border px-3 py-2 text-sm outline-none transition-all focus:ring-1";

const STASH_KEY = "jz_resume_draft";
const STASH_STEP_KEY = "jz_resume_step";
const MAX_POSITIONS = 3;

const EXP_LEVELS = ["none", "under_1", "1_3", "3_5", "5_plus"] as const;
const VALID_EXP_SET = new Set<string>(EXP_LEVELS);
const BUILTIN_LANGS = ["uz", "ru", "en", "tr", "tg"] as const;
const LANG_LEVELS = ["none", "a1_a2", "b1_b2", "c1_c2", "native"] as const;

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

function parseYear(v: unknown): number | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1900 && v <= 2100) {
    return v;
  }
  if (typeof v === "string" && v.trim() !== "") {
    const m = /^(\d{4})/.exec(v.trim());
    if (m) {
      const y = Number(m[1]);
      return y >= 1900 && y <= 2100 ? y : null;
    }
  }
  return null;
}

export function reviveDraft(d: Record<string, unknown>): ResumeDraft {
  const positions = Array.isArray(d.positions)
    ? d.positions
        .filter((p): p is string => typeof p === "string")
        .slice(0, MAX_POSITIONS)
    : [];

  const expLevel =
    typeof d.experienceLevel === "string" &&
    VALID_EXP_SET.has(d.experienceLevel)
      ? d.experienceLevel
      : "";

  const educations: EducationEntry[] = (
    Array.isArray(d.educations) ? d.educations : []
  ).map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof e.id === "string" && e.id ? e.id : undefined,
      institution: typeof e.institution === "string" ? e.institution : "",
      degree: typeof e.degree === "string" ? e.degree : "",
      field: typeof e.field === "string" ? e.field : "",
      startYear: parseYear(e.startYear),
      endYear: parseYear(e.endYear),
      current: e.current === true,
    };
  });

  const experiences: ExperienceEntry[] = (
    Array.isArray(d.experiences) ? d.experiences : []
  ).map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof e.id === "string" && e.id ? e.id : undefined,
      title: typeof e.title === "string" ? e.title : "",
      companyName: typeof e.companyName === "string" ? e.companyName : "",
      description: typeof e.description === "string" ? e.description : "",
      startYear: parseYear(e.startYear),
      startMonth:
        typeof e.startMonth === "number" &&
        e.startMonth >= 1 &&
        e.startMonth <= 12
          ? e.startMonth
          : null,
      endYear: parseYear(e.endYear),
      endMonth:
        typeof e.endMonth === "number" && e.endMonth >= 1 && e.endMonth <= 12
          ? e.endMonth
          : null,
      current: e.current === true,
    };
  });

  const certificates: CertificateEntry[] = (
    Array.isArray(d.certificates) ? d.certificates : []
  ).map((raw) => {
    const cert = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof cert.id === "string" && cert.id ? cert.id : undefined,
      name: typeof cert.name === "string" ? cert.name : "",
      organization:
        typeof cert.organization === "string" ? cert.organization : "",
      issuedYear: parseYear(cert.issuedYear ?? cert.issueDate),
      expiryYear: parseYear(cert.expiryYear),
    };
  });

  const languages =
    d.languages &&
    typeof d.languages === "object" &&
    !Array.isArray(d.languages)
      ? Object.fromEntries(
          Object.entries(d.languages as Record<string, unknown>).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        )
      : {};

  return {
    ...EMPTY_RESUME,
    positions,
    fullName: typeof d.fullName === "string" ? d.fullName : "",
    region: typeof d.region === "string" && d.region ? d.region : null,
    city: typeof d.city === "string" && d.city ? d.city : null,
    experienceLevel: expLevel,
    phone: typeof d.phone === "string" ? d.phone : "",
    expectedSalary:
      typeof d.expectedSalary === "string" ? d.expectedSalary : "",
    currency: d.currency === "USD" ? "USD" : "UZS",
    summary: typeof d.summary === "string" ? d.summary : "",
    summaryAiGenerated: d.summaryAiGenerated === true,
    languages,
    educations,
    experiences,
    certificates,
    resumeExists: d.resumeExists === true,
  };
}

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

export function ResumeWizard({
  initial,
  next: nextParam,
}: {
  initial: ResumeDraft;
  /** Where to send the seeker once the résumé is saved — the job they were
   * applying to when quick-apply found they had no résumé. Locale-prefixed
   * and sanitized through safeNext before use. */
  next?: string;
}) {
  const t = useTranslations("resume");
  const tc = useTranslations("common");
  // Ties each visible label to its field (screen readers, click-to-focus).
  const uid = useId();
  const router = useRouter();
  const locale = useLocale();

  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ResumeDraft>(() => ({
    ...initial,
    positions: initial.positions.length > 0 ? initial.positions : [""],
  }));
  const [stashVersion, setStashVersion] = useState(0);
  const [customLang, setCustomLang] = useState("");
  const [error, setError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [pending, start] = useTransition();

  const draftRef = useRef(draft);
  const stepRef = useRef(step);
  useEffect(() => {
    draftRef.current = draft;
    stepRef.current = step;
  }, [draft, step]);

  // Auth-last: if the guest signed in at save-time and came back, restore the
  // résumé they were filling and jump to the final step so one tap finishes it.
  useEffect(() => {
    const saved = sessionStorage.getItem(STASH_KEY);
    if (!saved) return;
    const savedStep = sessionStorage.getItem(STASH_STEP_KEY);
    sessionStorage.removeItem(STASH_KEY);
    sessionStorage.removeItem(STASH_STEP_KEY);
    try {
      const revived = reviveDraft(JSON.parse(saved) as Record<string, unknown>);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft({
        ...revived,
        positions: revived.positions.length > 0 ? revived.positions : [""],
      });
      setStashVersion((v) => v + 1);
      const parsed = savedStep === null ? NaN : Number(savedStep);
      setStep(
        Number.isInteger(parsed) && parsed >= 0 && parsed <= 3 ? parsed : 3,
      );
    } catch {
      // Ignore malformed sessionStorage payloads.
    }
  }, []);

  useEffect(
    () =>
      registerDraftCapture(() => {
        sessionStorage.setItem(STASH_KEY, JSON.stringify(draftRef.current));
        sessionStorage.setItem(STASH_STEP_KEY, String(stepRef.current));
      }),
    [],
  );

  const set = <K extends keyof ResumeDraft>(key: K, value: ResumeDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const nonEmptyPositions = draft.positions
    .map((p) => p.trim())
    .filter(Boolean);

  const setPositionAt = (index: number, val: string) =>
    setDraft((d) => {
      const copy = [...d.positions];
      copy[index] = val;
      return { ...d, positions: copy };
    });

  const addPositionSlot = () =>
    setDraft((d) =>
      d.positions.length >= MAX_POSITIONS
        ? d
        : { ...d, positions: [...d.positions, ""] },
    );

  const removePositionSlot = (index: number) =>
    setDraft((d) => {
      const nextPositions = d.positions.filter((_, i) => i !== index);
      return {
        ...d,
        positions: nextPositions.length > 0 ? nextPositions : [""],
      };
    });

  const [aiPending, setAiPending] = useState(false);
  const [aiFellBack, setAiFellBack] = useState(false);

  async function writeSummaryWithAi() {
    const primaryRole = nonEmptyPositions[0] ?? "";
    if (aiPending || !primaryRole) return;
    setAiPending(true);
    setAiFellBack(false);
    try {
      const res = await generateResumeSummary({
        position: primaryRole,
        experienceLevel: draft.experienceLevel || null,
        city: draft.city || draft.region || null,
        notes: draft.summary || null,
        locale,
      });
      setDraft((d) => ({
        ...d,
        summary: res.summary,
        summaryAiGenerated: true,
      }));
      if (res.source === "template" && res.fellBack) setAiFellBack(true);
    } catch {
      setAiFellBack(true);
    } finally {
      setAiPending(false);
    }
  }

  const setLang = (code: string, level: string) =>
    setDraft((d) => {
      const nextLangs = { ...d.languages };
      if (!level || level === "none") {
        delete nextLangs[code];
      } else {
        nextLangs[code] = level;
      }
      return { ...d, languages: nextLangs };
    });

  const addCustomLanguage = () => {
    const cleaned = customLang.trim();
    if (!cleaned) return;
    setDraft((d) => ({
      ...d,
      languages: {
        ...d.languages,
        [cleaned]: d.languages[cleaned] || "b1_b2",
      },
    }));
    setCustomLang("");
  };

  const addEdu = () =>
    setDraft((d) => ({
      ...d,
      educations: [...d.educations, { ...EMPTY_EDU }],
    }));
  const removeEdu = (i: number) =>
    setDraft((d) => ({
      ...d,
      educations: d.educations.filter((_, j) => j !== i),
    }));
  const setEdu = <K extends keyof EducationEntry>(
    i: number,
    key: K,
    value: EducationEntry[K],
  ) =>
    setDraft((d) => ({
      ...d,
      educations: d.educations.map((e, j) =>
        j === i ? { ...e, [key]: value } : e,
      ),
    }));

  const addExp = () =>
    setDraft((d) => ({
      ...d,
      experiences: [...d.experiences, { ...EMPTY_EXP }],
    }));
  const removeExp = (i: number) =>
    setDraft((d) => ({
      ...d,
      experiences: d.experiences.filter((_, j) => j !== i),
    }));
  const setExp = <K extends keyof ExperienceEntry>(
    i: number,
    key: K,
    value: ExperienceEntry[K],
  ) =>
    setDraft((d) => ({
      ...d,
      experiences: d.experiences.map((e, j) =>
        j === i ? { ...e, [key]: value } : e,
      ),
    }));

  const addCert = () =>
    setDraft((d) => ({
      ...d,
      certificates: [...d.certificates, { ...EMPTY_CERT }],
    }));
  const removeCert = (i: number) =>
    setDraft((d) => ({
      ...d,
      certificates: d.certificates.filter((_, j) => j !== i),
    }));
  const setCert = <K extends keyof CertificateEntry>(
    i: number,
    key: K,
    value: CertificateEntry[K],
  ) =>
    setDraft((d) => ({
      ...d,
      certificates: d.certificates.map((c, j) =>
        j === i ? { ...c, [key]: value } : c,
      ),
    }));

  const steps = [
    t("stepPersonal"),
    t("stepExperience"),
    t("stepEducation"),
    t("stepContacts"),
  ];

  const valid =
    step === 0
      ? nonEmptyPositions.length > 0 && draft.fullName.trim() !== ""
      : step === 1
        ? VALID_EXP_SET.has(draft.experienceLevel)
        : step === 3
          ? isCompleteUzPhone(draft.phone)
          : true;

  function reloadSavedResume() {
    sessionStorage.removeItem(STASH_KEY);
    sessionStorage.removeItem(STASH_STEP_KEY);
    const url =
      `/${locale}/resumes/new` +
      (nextParam ? `?next=${encodeURIComponent(nextParam)}` : "");
    window.location.assign(url);
  }

  function next() {
    if (!valid) return;
    if (step < steps.length - 1) {
      setStep((s) => s + 1);
      return;
    }
    setError(false);
    setConflict(false);
    start(async () => {
      try {
        const payload: ResumeDraft = {
          ...draft,
          positions: nonEmptyPositions.slice(0, MAX_POSITIONS),
        };
        const res = await saveResume(payload);
        if (res.signedOut) {
          sessionStorage.setItem(STASH_KEY, JSON.stringify(payload));
          const back =
            `/${locale}/resumes/new` +
            (nextParam ? `?next=${encodeURIComponent(nextParam)}` : "");
          router.push(`/${locale}/sign-in?next=${encodeURIComponent(back)}`);
        } else if (res.conflict) {
          setConflict(true);
        } else if (res.error || !res.ok) {
          setError(true);
        } else {
          router.push(
            safeNext(nextParam, `/${locale}/account/recommended?saved=1`),
          );
        }
      } catch {
        setError(true);
      }
    });
  }

  const extraLanguages = Object.keys(draft.languages).filter(
    (code) => !(BUILTIN_LANGS as readonly string[]).includes(code),
  );

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-foreground text-center text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-2 text-center text-sm">
        {t("subtitle")}
      </p>

      {/* Progress */}
      <div className="mt-8 flex items-center justify-between px-2">
        {steps.map((s, i) => (
          <div key={s} className="flex flex-1 items-center last:flex-none">
            <div
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors",
                i <= step
                  ? "bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {i < step ? <Check className="size-4" /> : i + 1}
            </div>
            {i < steps.length - 1 && (
              <div
                className={cn(
                  "mx-2 h-0.5 flex-1 transition-colors",
                  i < step ? "bg-ink dark:bg-primary" : "bg-muted",
                )}
              />
            )}
          </div>
        ))}
      </div>

      <div className="mt-8">
        {step === 0 && (
          <div className="rise-in space-y-6">
            <div>
              <label
                htmlFor={`${uid}-name`}
                className="text-foreground mb-1.5 block text-sm font-semibold"
              >
                {t("fullName")}
              </label>
              <input
                id={`${uid}-name`}
                type="text"
                value={draft.fullName}
                onChange={(e) => set("fullName", e.target.value)}
                className={inputClass}
              />
              <p className="text-muted-foreground mt-1 text-xs">
                {t("fullNameHelp")}
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`${uid}-pos-0`}
                className="text-foreground block text-sm font-semibold"
              >
                {t("position")}
              </label>
              {draft.positions.map((pos, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <div className="flex-1">
                    <SuggestInput
                      id={`${uid}-pos-${idx}`}
                      value={pos}
                      onValueChange={(v) => setPositionAt(idx, v)}
                      placeholder={t("positionHint")}
                      suggest={suggestProfessions}
                      className={inputClass}
                    />
                  </div>
                  {draft.positions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePositionSlot(idx)}
                      aria-label={t("remove")}
                      className="text-muted-foreground hover:text-destructive rounded-lg p-2 transition-colors"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-xs">
                  {t("positionsHelp", { max: MAX_POSITIONS })}
                </p>
                {draft.positions.length < MAX_POSITIONS &&
                  (draft.positions[draft.positions.length - 1] ?? "").trim() !==
                    "" && (
                    <button
                      type="button"
                      onClick={addPositionSlot}
                      className="text-primary-ink flex shrink-0 items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <Plus className="size-3.5" />
                      {draft.positions.length + 1}/{MAX_POSITIONS}
                    </button>
                  )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor={`${uid}-summary`}
                  className="text-foreground text-sm font-semibold"
                >
                  {t("summaryLabel")}
                </label>
                <button
                  type="button"
                  onClick={writeSummaryWithAi}
                  disabled={aiPending || nonEmptyPositions.length === 0}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                    aiPending || nonEmptyPositions.length === 0
                      ? "bg-muted text-muted-foreground"
                      : "bg-muted text-foreground hover:bg-border",
                  )}
                >
                  {aiPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="size-3.5" />
                  )}
                  {aiPending ? t("aiWriting") : t("aiWrite")}
                </button>
              </div>
              <textarea
                id={`${uid}-summary`}
                value={draft.summary}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((d) => ({
                    ...d,
                    summary: val,
                    summaryAiGenerated: false,
                  }));
                }}
                placeholder={t("summaryHint")}
                rows={4}
                className={inputClass}
              />
              <p className="text-muted-foreground mt-1.5 text-xs">
                {aiFellBack
                  ? t("aiFellBack")
                  : draft.summaryAiGenerated
                    ? t("aiRealityCheckOn")
                    : t("aiHint")}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`${uid}-region`}
                  className="text-foreground mb-1.5 block text-sm font-semibold"
                >
                  {t("region")}
                </label>
                <select
                  id={`${uid}-region`}
                  value={draft.region || ""}
                  onChange={(e) => {
                    const nextRegion = e.target.value || null;
                    setDraft((d) => ({ ...d, region: nextRegion, city: null }));
                  }}
                  className={inputClass}
                >
                  <option value="">{t("regionAny")}</option>
                  {UZ_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${uid}-district`}
                  className="text-foreground mb-1.5 block text-sm font-semibold"
                >
                  {t("district")}
                </label>
                <select
                  id={`${uid}-district`}
                  value={draft.city || ""}
                  onChange={(e) => set("city", e.target.value || null)}
                  disabled={!draft.region}
                  className={inputClass}
                >
                  <option value="">{t("districtAny")}</option>
                  {draft.region &&
                    districtsFor(draft.region).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="rise-in space-y-8">
            <div role="group" aria-labelledby={`${uid}-explevel`}>
              <p
                id={`${uid}-explevel`}
                className="text-foreground mb-1.5 block text-sm font-semibold"
              >
                {t("experience")}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {EXP_LEVELS.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => set("experienceLevel", code)}
                    aria-pressed={draft.experienceLevel === code}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-sm font-medium transition-all",
                      draft.experienceLevel === code
                        ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background font-semibold"
                        : "border-border bg-card text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {t(`exp.${code}`)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor={`${uid}-salary`}
                className="text-foreground mb-1.5 block text-sm font-semibold"
              >
                {t("expectedSalary")}
              </label>
              <div className="flex gap-2">
                <input
                  id={`${uid}-salary`}
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={draft.expectedSalary}
                  onChange={(e) => set("expectedSalary", e.target.value)}
                  placeholder={t("salaryHint")}
                  className={cn(inputClass, "flex-1")}
                />
                <select
                  aria-label={t("currency")}
                  value={draft.currency === "USD" ? "USD" : "UZS"}
                  onChange={(e) =>
                    set("currency", e.target.value === "USD" ? "USD" : "UZS")
                  }
                  className={cn(inputClass, "w-28 shrink-0")}
                >
                  <option value="UZS">UZS</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>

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

              {draft.experiences.map((exp, i) => (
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
                        onChange={(e) =>
                          setExp(i, "companyName", e.target.value)
                        }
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
                      id={`exp-current-${i}`}
                      checked={exp.current}
                      onChange={(e) => setExp(i, "current", e.target.checked)}
                      className="accent-ink focus:ring-ring size-4 rounded border-gray-300"
                    />
                    <label
                      htmlFor={`exp-current-${i}`}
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
          </div>
        )}

        {step === 2 && (
          <div className="rise-in space-y-8">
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

              {draft.educations.map((edu, i) => (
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
                        onChange={(e) =>
                          setEdu(i, "institution", e.target.value)
                        }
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
                      id={`edu-current-${i}`}
                      checked={edu.current === true}
                      onChange={(e) => setEdu(i, "current", e.target.checked)}
                      className="accent-ink focus:ring-ring size-4 rounded border-gray-300"
                    />
                    <label
                      htmlFor={`edu-current-${i}`}
                      className="text-muted-foreground text-xs font-medium"
                    >
                      {t("studying")}
                    </label>
                  </div>
                </div>
              ))}
            </div>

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

              {draft.certificates.map((cert, i) => (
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
                        onChange={(e) =>
                          setCert(i, "organization", e.target.value)
                        }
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

            <div className="space-y-4">
              <h2 className="text-foreground text-sm font-semibold">
                {t("languages")}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {BUILTIN_LANGS.map((code) => (
                  <div
                    key={code}
                    className="border-border bg-card flex items-center justify-between rounded-xl border p-3"
                  >
                    <span className="text-foreground text-sm font-medium">
                      {t(`lang.${code}`)}
                    </span>
                    <select
                      aria-label={t(`lang.${code}`)}
                      value={draft.languages[code] ?? "none"}
                      onChange={(e) => setLang(code, e.target.value)}
                      className="bg-accent text-foreground rounded-lg border-none px-2 py-1 text-xs outline-none"
                    >
                      {LANG_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {t(`level.${lvl}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {extraLanguages.map((code) => (
                  <div
                    key={code}
                    className="border-border bg-card flex items-center justify-between rounded-xl border p-3"
                  >
                    <span className="text-foreground text-sm font-medium">
                      {code}
                    </span>
                    <select
                      aria-label={code}
                      value={draft.languages[code] ?? "none"}
                      onChange={(e) => setLang(code, e.target.value)}
                      className="bg-accent text-foreground rounded-lg border-none px-2 py-1 text-xs outline-none"
                    >
                      {LANG_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {t(`level.${lvl}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label={t("addLanguageHint")}
                  value={customLang}
                  onChange={(e) => setCustomLang(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomLanguage();
                    }
                  }}
                  placeholder={t("addLanguageHint")}
                  className={cn(inputClass, "flex-1")}
                />
                <button
                  type="button"
                  onClick={addCustomLanguage}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                  )}
                >
                  {t("addLanguage")}
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="rise-in space-y-6">
            <div>
              <label
                htmlFor={`${uid}-phone`}
                className="text-foreground mb-1.5 block text-sm font-semibold"
              >
                {t("phone")}
              </label>
              <UzPhoneInput
                id={`${uid}-phone`}
                key={stashVersion}
                value={draft.phone}
                onChange={(v) => set("phone", v)}
              />
            </div>

            {conflict && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                  <p className="text-foreground font-medium">
                    {t("errConflict")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={reloadSavedResume}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "inline-flex items-center gap-1.5",
                  )}
                >
                  <RefreshCw className="size-3.5" />
                  {t("errConflictReload")}
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="bg-destructive/10 text-destructive rounded-xl p-3 text-sm font-medium"
              >
                {t("errSave")}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-10 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => (step > 0 ? setStep((s) => s - 1) : router.back())}
          className={cn(
            buttonVariants({ variant: "outline", size: "md" }),
            "flex-1",
          )}
        >
          {step === 0 ? tc("close") : t("back")}
        </button>
        <button
          type="button"
          onClick={next}
          disabled={!valid || pending}
          className={cn(
            buttonVariants({ variant: "ink", size: "md" }),
            "flex-1",
          )}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : step === steps.length - 1 ? (
            t("finish")
          ) : (
            t("next")
          )}
        </button>
      </div>
    </div>
  );
}
