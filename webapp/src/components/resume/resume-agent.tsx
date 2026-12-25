"use client";

import { ArrowUp, FileUp, Loader2, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { ResumeDraft } from "@/lib/data/resume-draft";
import {
  AGENT_ERRORS,
  fromAgentReply,
  MAX_AGENT_QUESTIONS,
  toAgentDraft,
  type AgentError,
  type AgentMessage,
} from "@/lib/resume-agent";
import { cn } from "@/lib/utils";

import { inputClass } from "./resume-history";
import { ResumeSheet } from "./resume-sheet";
import { readResumeFile } from "./resume-file";
import { reviveDraft } from "./revive-draft";

const KEY = "jz_resume_agent";

interface Talk {
  draft: ResumeDraft;
  messages: AgentMessage[];
  options: string[];
  done: boolean;
  fromFile: boolean;
}

function readTalk(): Talk | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (!raw || !Array.isArray(raw.messages)) return null;
    return {
      draft: reviveDraft(raw.draft ?? {}),
      messages: raw.messages.filter(
        (m: AgentMessage) =>
          (m?.role === "agent" || m?.role === "person") &&
          typeof m.text === "string",
      ),
      options: Array.isArray(raw.options) ? raw.options.map(String) : [],
      done: raw.done === true,
      fromFile: raw.fromFile === true,
    };
  } catch {
    return null;
  }
}

export function clearResumeTalk(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* Restricted storage. */
  }
}

/**
 * The résumé agent: it asks, the person answers in their own words, and the
 * résumé grows beside the talk. Or it starts from an uploaded résumé. Every
 * step goes to the `resume-agent` edge function and comes back as a whole
 * draft; the talk is kept for this tab only.
 */
export function ResumeAgent({
  mode,
  initial,
  onForm,
  onBack,
}: {
  mode: "chat" | "file";
  initial: ResumeDraft;
  /** Opens the ordinary form with what there is so far. */
  onForm: (draft: ResumeDraft) => void;
  onBack: () => void;
}) {
  const t = useTranslations("resume.agent");
  const locale = useLocale();
  const uid = useId();
  const [talk, setTalk] = useState<Talk>({
    draft: initial,
    messages: [],
    options: [],
    done: false,
    fromFile: false,
  });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<"reading" | "thinking" | null>(null);
  const [error, setError] = useState<AgentError | null>(null);
  const [typed, setTyped] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // The tab was reloaded, or the language changed, in the middle of the talk.
  useEffect(() => {
    const kept = readTalk();
    if (!kept || kept.messages.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTalk(kept);
    setAgreed(true);
  }, []);

  useEffect(() => {
    if (talk.messages.length === 0) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(talk));
    } catch {
      /* Private mode: the talk lives in memory. */
    }
    endRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    if (!talk.done) answerRef.current?.focus({ preventScroll: true });
  }, [talk]);

  async function step(
    messages: AgentMessage[],
    file?: { fileBase64: string; mimeType: string },
  ) {
    setBusy(file ? "reading" : "thinking");
    setError(null);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error: failed } = await createClient().functions.invoke(
        "resume-agent",
        {
          body: {
            aiConsent: true,
            locale,
            draft: toAgentDraft(talk.draft),
            messages,
            ...file,
          },
        },
      );
      const reply = failed ? null : fromAgentReply(talk.draft, data ?? {});
      if (!reply) {
        const reason = AGENT_ERRORS.find((e) => e === data?.reason);
        setError(reason ?? "failed");
        return;
      }
      setTalk({
        draft: reply.draft,
        messages: reply.question
          ? [...messages, { role: "agent", text: reply.question }]
          : messages.length
            ? messages
            : [{ role: "agent", text: t("ready") }],
        options: reply.options,
        done: reply.done,
        fromFile: talk.fromFile || Boolean(file),
      });
    } catch {
      setError("failed");
    } finally {
      setBusy(null);
    }
  }

  function answer(text: string) {
    const said = text.trim();
    if (!said || busy) return;
    const messages: AgentMessage[] = [
      ...talk.messages,
      { role: "person", text: said },
    ];
    // Shown at once, and still there if the answer has to be sent again.
    setTalk((now) => ({ ...now, messages, options: [] }));
    setTyped("");
    void step(messages);
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setAgreed(true);
    setBusy("reading");
    setError(null);
    const read = await readResumeFile(file).catch(() => ({
      error: "unsupported_type" as const,
    }));
    if ("error" in read) {
      setBusy(null);
      setError(read.error);
      return;
    }
    await step([], read);
  }

  const last = talk.messages.at(-1);
  const waiting = last?.role === "person" && !busy;
  const asked = talk.messages.filter((m) => m.role === "agent").length;
  const started = talk.messages.length > 0;
  const hasResume =
    talk.draft.positions.some((p) => p.trim()) ||
    talk.draft.experiences.length > 0 ||
    (talk.draft.skills?.length ?? 0) > 0;

  const picker = (
    <input
      ref={fileRef}
      type="file"
      accept="application/pdf,image/*"
      className="sr-only"
      // The visible button opens it.
      tabIndex={-1}
      aria-hidden
      aria-label={t("agreeFile")}
      onChange={(e) => {
        void pick(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  const problem = error ? (
    <div
      role="alert"
      className="border-border bg-card space-y-3 rounded-xl border p-4 text-sm"
    >
      <p className="text-foreground">{t(`err.${error}`)}</p>
      <div className="flex flex-wrap gap-2">
        {error === "failed" && waiting ? (
          <button
            type="button"
            onClick={() => void step(talk.messages)}
            className={buttonVariants({ size: "sm" })}
          >
            {t("retry")}
          </button>
        ) : null}
        {!started &&
        mode === "file" &&
        error !== "limit" &&
        error !== "unavailable" ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={buttonVariants({ size: "sm" })}
          >
            {t("retry")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onForm(talk.draft)}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          {t("openForm")}
        </button>
      </div>
    </div>
  ) : null;

  if (!started) {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <h1 className="text-foreground text-[clamp(1.5rem,3.2vw,2.25rem)] leading-[1.08] font-light tracking-[-0.04em] text-balance">
          {mode === "file" ? t("file") : t("chat")}
        </h1>
        {busy ? (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 text-sm"
          >
            <Loader2 className="size-4 shrink-0 animate-spin" />
            {t(busy)}
          </p>
        ) : (
          <>
            {problem}
            {!agreed || !error ? (
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {t("consent")}
              </p>
            ) : null}
            {!error ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (mode === "file") return fileRef.current?.click();
                    setAgreed(true);
                    setTalk((now) => ({
                      ...now,
                      messages: [{ role: "agent", text: t("first") }],
                    }));
                  }}
                  className={buttonVariants({ size: "md" })}
                >
                  {mode === "file" ? (
                    <FileUp className="size-4" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  {mode === "file" ? t("agreeFile") : t("agree")}
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className={buttonVariants({ size: "md", variant: "ghost" })}
                >
                  {t("back")}
                </button>
              </div>
            ) : null}
          </>
        )}
        {mode === "file" ? picker : null}
      </div>
    );
  }

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section aria-label={t("chat")} className="min-w-0 space-y-4">
        <ol className="space-y-3" aria-live="polite">
          {talk.messages.map((m, i) => (
            <li
              key={i}
              className={cn(
                "w-fit max-w-[88%] rounded-2xl px-4 py-2.5 text-[0.95rem] leading-relaxed break-words whitespace-pre-line",
                m.role === "agent"
                  ? "bg-muted text-foreground rounded-bl-md"
                  : "bg-primary text-primary-foreground ml-auto rounded-br-md",
              )}
            >
              {m.text}
            </li>
          ))}
        </ol>
        {busy ? (
          <p
            role="status"
            className="text-muted-foreground flex items-center gap-2 text-sm"
          >
            <Loader2 className="size-4 shrink-0 animate-spin" />
            {t(busy)}
          </p>
        ) : null}
        {problem}

        {talk.done ? (
          <div className="border-border bg-card space-y-3 rounded-2xl border p-5">
            <p className="text-foreground text-lg font-semibold">
              {t("ready")}
            </p>
            <p className="text-muted-foreground text-sm text-pretty">
              {t("readyHelp")}
            </p>
            {talk.fromFile ? (
              <p className="text-foreground text-sm font-medium text-pretty">
                {t("check")}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => onForm(talk.draft)}
              className={cn(buttonVariants({ size: "md" }), "w-full")}
            >
              {t("toForm")}
            </button>
          </div>
        ) : !busy && !error ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              answer(typed);
            }}
            className="space-y-3"
          >
            {talk.options.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {talk.options.map((option) => (
                  <li key={option}>
                    <button
                      type="button"
                      onClick={() => answer(option)}
                      className={buttonVariants({
                        size: "sm",
                        variant: "outline",
                      })}
                    >
                      {option}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex items-end gap-2">
              <label htmlFor={`${uid}-answer`} className="sr-only">
                {t("answer")}
              </label>
              <textarea
                ref={answerRef}
                id={`${uid}-answer`}
                rows={2}
                maxLength={1500}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    answer(typed);
                  }
                }}
                placeholder={t("answerHint")}
                className={cn(inputClass, "resize-none text-base")}
              />
              <button
                type="submit"
                disabled={!typed.trim()}
                aria-label={t("send")}
                className="bg-primary text-primary-foreground flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
              >
                <ArrowUp className="size-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => answer(t("skipped"))}
                className="text-muted-foreground hover:text-foreground py-2 text-sm underline underline-offset-4"
              >
                {t("skip")}
              </button>
              <span className="text-muted-foreground text-xs">
                {t("count", {
                  n: Math.min(asked, MAX_AGENT_QUESTIONS),
                  max: MAX_AGENT_QUESTIONS,
                })}
              </span>
            </div>
            {hasResume ? (
              <button
                type="button"
                onClick={() =>
                  setTalk((now) => ({ ...now, done: true, options: [] }))
                }
                className={cn(
                  buttonVariants({ size: "sm", variant: "outline" }),
                  "w-full",
                )}
              >
                {t("finish")}
              </button>
            ) : null}
          </form>
        ) : null}
        <div ref={endRef} />
      </section>

      <section
        aria-label={t("preview")}
        className="min-w-0 lg:sticky lg:top-24"
      >
        {hasResume ? (
          <ResumeSheet draft={talk.draft} />
        ) : (
          <p className="border-border text-muted-foreground rounded-2xl border border-dashed p-8 text-center text-sm text-pretty">
            {t("previewEmpty")}
          </p>
        )}
      </section>
    </div>
  );
}
