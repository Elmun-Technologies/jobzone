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
import { generateResumeSummary, type ResumeSummaryResult } from "@/lib/actions/ai-resume";
import { saveResume } from "@/lib/actions/resume";
import { safeNext } from "@/lib/auth/safe-next";
import type { ResumeDraft } from "@/lib/data/resume-draft";
import { registerDraftCapture } from "@/lib/draft-stash";
import { suggestProfessions } from "@/lib/professions";
import { cn } from "@/lib/utils";
import { districtsFor } from "@/lib/uz-districts";
import { isCompleteUzPhone } from "@/lib/uz-phone";
import { UZ_REGIONS } from "@/lib/uz-regions";
import { visitEvent } from "@/lib/visits/client";

import { SkillsInput } from "./skills-input";
import {
  Certificates,
  EducationHistory,
  inputClass,
  WorkHistory,
} from "./resume-history";
import {
  EXP_LEVELS,
  MAX_POSITIONS,
  reviveDraft,
  VALID_EXP_SET,
} from "./revive-draft";

export { reviveDraft } from "./revive-draft";

const STASH_KEY = "jz_resume_draft";
const STASH_STEP_KEY = "jz_resume_step";

const BUILTIN_LANGS = ["uz", "ru", "en", "tr", "tg"] as const;
const LANG_LEVELS = ["none", "a1_a2", "b1_b2", "c1_c2", "native"] as const;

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

  const [aiOpen, setAiOpen] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [aiError, setAiError] = useState(false);
  const [suggestion, setSuggestion] = useState<ResumeSummaryResult | null>(null);

  function closeAi() {
    setAiOpen(false);
    setIncludeNotes(false);
    setSuggestion(null);
    setAiError(false);
  }

  async function writeSummaryWithAi() {
    const primaryRole = nonEmptyPositions[0] ?? "";
    if (!aiOpen || aiPending || !primaryRole) return;
    setAiPending(true);
    setAiError(false);
    try {
      const res = await generateResumeSummary({
        position: primaryRole,
        experienceLevel: draft.experienceLevel || null,
        aiConsent: true,
        includeNotes,
        ...(includeNotes ? { notes: draft.summary.slice(0, 800) } : {}),
        locale,
      });
      setSuggestion(res);
    } catch {
      setAiError(true);
    } finally {
      setIncludeNotes(false);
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
          visitEvent("resume_saved");
          router.push(
            safeNext(nextParam, `/${locale}/account/resume?saved=1`),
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
                  onClick={() => aiOpen ? closeAi() : setAiOpen(true)}
                  aria-expanded={aiOpen}
                  aria-controls={`${uid}-ai`}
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
              {aiOpen && (
                <div id={`${uid}-ai`} className="bg-muted mb-3 space-y-3 rounded-xl p-3 text-sm">
                  {suggestion ? (
                    <div role="status">
                      <p className="font-medium">{t("aiPrivacyReview")}</p>
                      {suggestion.source === "template" && <p>{t("aiPrivacyTemplate")}</p>}
                      <p className="mt-2 whitespace-pre-line break-words">{suggestion.summary}</p>
                    </div>
                  ) : (
                    <>
                      <p>{t("aiPrivacyNotice")}</p>
                      {draft.summary.trim() && (
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={includeNotes}
                            disabled={aiPending}
                            onChange={(e) => setIncludeNotes(e.target.checked)}
                          />
                          {t("aiPrivacyIncludeNotes")}
                        </label>
                      )}
                      {aiError && <p role="alert">{tc("error")}</p>}
                    </>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {suggestion ? (
                      <button
                        type="button"
                        className={buttonVariants({ size: "sm" })}
                        onClick={() => {
                          setDraft((d) => ({
                            ...d,
                            summary: suggestion.summary,
                            summaryAiGenerated: suggestion.source === "glm",
                          }));
                          closeAi();
                        }}
                      >
                        {t("aiPrivacyUse")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={buttonVariants({ size: "sm" })}
                        onClick={writeSummaryWithAi}
                        disabled={aiPending || !nonEmptyPositions.length}
                      >
                        {aiPending ? t("aiWriting") : t("aiPrivacySend")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={buttonVariants({ size: "sm", variant: "outline" })}
                      disabled={aiPending}
                      onClick={closeAi}
                    >
                      {t("aiPrivacyClose")}
                    </button>
                  </div>
                </div>
              )}
              <textarea
                id={`${uid}-summary`}
                value={draft.summary}
                onChange={(e) => {
                  const val = e.target.value;
                  setIncludeNotes(false);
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
                {draft.summaryAiGenerated ? t("aiRealityCheckOn") : t("aiHint")}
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

            <WorkHistory
              entries={draft.experiences}
              onChange={(value) => set("experiences", value)}
            />

            <SkillsInput
              value={draft.skills ?? []}
              onChange={(value) => set("skills", value)}
            />
          </div>
        )}

        {step === 2 && (
          <div className="rise-in space-y-8">
            <EducationHistory
              entries={draft.educations}
              onChange={(value) => set("educations", value)}
            />
            <Certificates
              entries={draft.certificates}
              onChange={(value) => set("certificates", value)}
            />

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
