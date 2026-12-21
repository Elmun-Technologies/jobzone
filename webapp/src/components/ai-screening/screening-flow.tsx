"use client";

import { CheckCircle2, Clock, Loader2, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import {
  declineScreening,
  interviewTurn,
  startScreening,
  submitScreeningTest,
  type CandidateError,
} from "@/lib/actions/ai-screening";
import {
  clock,
  screeningLangFor,
  secondsLeft,
  testAnswers,
  type MyScreening,
  type ScreeningLang,
  type TranscriptTurn,
} from "@/lib/ai-screening";
import { formatDate } from "@/lib/format";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const ERROR_KEY: Record<CandidateError, string> = {
  closed: "errorClosed",
  expired: "errorExpired",
  timeOver: "errorTimeOver",
  unavailable: "errorUnavailable",
  rateLimited: "errorRateLimited",
  failed: "errorFailed",
};

const card = "border-border bg-card rounded-2xl border p-5 sm:p-6";

/**
 * The candidate's side of an AI screening: consent, the timed test, the
 * interview. The server page reads `my_screening` and remounts this on every
 * status change (`key`), so each step starts from what the database says.
 * There is no score anywhere here: the reader has none.
 */
export function ScreeningFlow({
  applicationId,
  screening,
}: {
  applicationId: string;
  screening: MyScreening;
}) {
  // A new step starts at its top: the page keeps its scroll position across
  // router.refresh(), which would open the interview (or the closing words)
  // wherever the test's last question happened to be.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screening.status]);

  switch (screening.status) {
    case "invited":
      return <Invitation key={applicationId} applicationId={applicationId} screening={screening} />;
    case "testing":
      return <TestStep applicationId={applicationId} screening={screening} />;
    case "interview":
      return <Interview applicationId={applicationId} screening={screening} />;
    case "declined":
      return <Closed kind="declined" />;
    case "expired":
      return <Closed kind="expired" />;
    default:
      return <Closed kind="done" />;
  }
}

function Closed({ kind }: { kind: "done" | "declined" | "expired" }) {
  const t = useTranslations("aiScreening");
  return (
    <div className={cn(card, "text-center")}>
      {kind === "done" ? (
        <CheckCircle2 className="text-primary-ink mx-auto mb-3 size-10" />
      ) : null}
      <h2 className="text-foreground text-lg font-semibold">
        {t(`${kind}Title`)}
      </h2>
      <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm text-pretty">
        {t(`${kind}Body`)}
      </p>
      <Link
        href="/account/applications"
        className={cn(buttonVariants({ variant: "ink", size: "sm" }), "mt-5")}
      >
        {t("backToApplications")}
      </Link>
    </div>
  );
}

function Invitation({
  applicationId,
  screening,
}: {
  applicationId: string;
  screening: MyScreening;
}) {
  const t = useTranslations("aiScreening");
  const locale = useLocale();
  const router = useRouter();
  const [lang, setLang] = useState<ScreeningLang>(screeningLangFor(locale));
  const [consented, setConsented] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  function run(action: "start" | "decline") {
    if (action === "start" && !consented) return;
    start(async () => {
      const res =
        action === "start"
          ? await startScreening(applicationId, lang, locale, consented)
          : await declineScreening(applicationId, locale);
      if (!res.ok) {
        toast({ title: t(ERROR_KEY[res.error ?? "failed"]), variant: "error" });
      }
      // Either way the page shows what the database now says.
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className={card}>
        <p className="text-foreground text-sm text-pretty">{t("introLead")}</p>
        <ol className="mt-4 space-y-3">
          <li className="flex gap-3">
            <span className="bg-muted text-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
              1
            </span>
            <div>
              <p className="text-foreground text-sm font-semibold">
                {t("stepTestTitle")}
              </p>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("stepTestBody", {
                  count: screening.testSize,
                  minutes: screening.testMinutes,
                })}
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <span className="bg-muted text-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold">
              2
            </span>
            <div>
              <p className="text-foreground text-sm font-semibold">
                {t("stepInterviewTitle")}
              </p>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("stepInterviewBody")}
              </p>
            </div>
          </li>
        </ol>
      </div>

      <div className={card}>
        <h2 className="text-foreground text-sm font-semibold">
          {t("fairTitle")}
        </h2>
        <ul className="text-muted-foreground mt-2 list-disc space-y-1.5 pl-5 text-sm text-pretty">
          <li>{t("privacyDecision")}</li>
          <li>{t("fairQuestions")}</li>
          <li>{t("privacyNotice")}</li>
          <li>{t("fairDecline")}</li>
        </ul>
      </div>

      <div className={card}>
        <fieldset disabled={pending}>
          <legend className="text-foreground text-sm font-semibold">
            {t("langLabel")}
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["uz", "ru"] as const).map((l) => (
              <label
                key={l}
                className={cn(
                  "border-border flex h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                  lang === l
                    ? "bg-foreground text-background border-transparent"
                    : "bg-muted text-foreground hover:bg-muted/70",
                )}
              >
                <input
                  type="radio"
                  name="screening-lang"
                  value={l}
                  checked={lang === l}
                  onChange={() => setLang(l)}
                  className="sr-only"
                />
                {t(l === "uz" ? "langUz" : "langRu")}
              </label>
            ))}
          </div>
        </fieldset>
        {screening.expiresAt ? (
          <p className="text-muted-foreground mt-4 text-sm">
            {t("expiresOn", { date: formatDate(screening.expiresAt) })}
          </p>
        ) : null}
        <label className="text-foreground mt-4 flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={consented}
            disabled={pending}
            onChange={(event) => setConsented(event.target.checked)}
          />
          {t("privacyConsent")}
        </label>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Button
            type="button"
            variant="ink"
            disabled={pending || !consented}
            onClick={() => run("start")}
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            {t("start")}
          </Button>
          {confirming ? (
            <span className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-muted-foreground">
                {t("declineConfirm")}
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run("decline")}
                className="text-destructive py-2 font-semibold underline underline-offset-4 disabled:opacity-50"
              >
                {t("declineYes")}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming(false)}
                className="text-muted-foreground hover:text-foreground py-2 font-semibold underline underline-offset-4"
              >
                {t("declineNo")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(true)}
              className="text-muted-foreground hover:text-foreground py-2 text-sm font-semibold underline underline-offset-4"
            >
              {t("decline")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TestStep({
  applicationId,
  screening,
}: {
  applicationId: string;
  screening: MyScreening;
}) {
  const t = useTranslations("aiScreening");
  const locale = useLocale();
  const router = useRouter();
  const questions = screening.test?.questions ?? [];
  const deadline = screening.test?.deadline ?? null;
  const [chosen, setChosen] = useState<Record<number, number>>({});
  // Null until mounted: the server's clock and the reader's can differ, and a
  // countdown rendered on the server would not match the first client paint.
  const [left, setLeft] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const sent = useRef(false);
  const chosenRef = useRef(chosen);
  useEffect(() => {
    chosenRef.current = chosen;
  }, [chosen]);

  const send = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    start(async () => {
      const res = await submitScreeningTest(
        applicationId,
        testAnswers(questions.length, chosenRef.current),
        locale,
      );
      if (!res.ok) {
        toast({ title: t(ERROR_KEY[res.error ?? "failed"]), variant: "error" });
        // A network failure may be retried; a closed test is over.
        if (res.error === "failed") sent.current = false;
      }
      router.refresh();
    });
  }, [applicationId, locale, questions.length, router, t]);

  useEffect(() => {
    const tick = () => {
      const s = secondsLeft(deadline, Date.now());
      setLeft(s);
      // Time is up: what is marked is what counts.
      if (s <= 0 && deadline) send();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline, send]);

  const answered = Object.keys(chosen).length;
  const open = questions.length - answered;
  const timeUp = left !== null && left <= 0;

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "border-border bg-card sticky top-16 z-10 flex items-center justify-between gap-3 rounded-full border px-4 py-2 text-sm",
          left !== null && left <= 60 ? "text-destructive" : "text-foreground",
        )}
        role="timer"
        aria-live="off"
      >
        <span className="flex items-center gap-2 font-semibold tabular-nums">
          <Clock className="size-4" />
          {timeUp
            ? t("timeUp")
            : t("timeLeft", { time: left === null ? "–:––" : clock(left) })}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {t("answeredOf", { n: answered, total: questions.length })}
        </span>
      </div>

      <fieldset disabled={pending || timeUp} className="space-y-4">
        {questions.map((q, i) => (
          <div key={i} className={card}>
            <p className="text-muted-foreground text-xs font-semibold tabular-nums">
              {i + 1} / {questions.length}
            </p>
            <p className="text-foreground mt-1 font-medium text-pretty">
              {q.prompt}
            </p>
            <div className="mt-3 space-y-2">
              {q.options.map((o, j) => (
                <label
                  key={j}
                  className={cn(
                    "border-border flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors",
                    chosen[i] === j
                      ? "border-foreground bg-muted text-foreground"
                      : "text-foreground hover:bg-muted/60",
                  )}
                >
                  <input
                    type="radio"
                    name={`q-${i}`}
                    checked={chosen[i] === j}
                    onChange={() => setChosen((c) => ({ ...c, [i]: j }))}
                    className="accent-foreground size-4 shrink-0"
                  />
                  <span className="text-pretty">{o}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        {confirming && open > 0 ? (
          <>
            <span className="text-muted-foreground text-sm">
              {t("unanswered", { count: open })}
            </span>
            <Button
              type="button"
              variant="ink"
              disabled={pending}
              onClick={send}
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              {t("submitAnyway")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              {t("keepAnswering")}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="ink"
            disabled={pending}
            onClick={() => (open > 0 ? setConfirming(true) : send())}
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            {t("submitTest")}
          </Button>
        )}
      </div>
    </div>
  );
}

function Interview({
  applicationId,
  screening,
}: {
  applicationId: string;
  screening: MyScreening;
}) {
  const t = useTranslations("aiScreening");
  const locale = useLocale();
  const router = useRouter();
  const [turns, setTurns] = useState<TranscriptTurn[]>(screening.transcript);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // What to send again after a failed step ("" = just ask for the question).
  const [retry, setRetry] = useState<string | null>(null);
  const [error, setError] = useState<CandidateError | null>(null);
  const [done, setDone] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const step = useCallback(
    async (answer: string) => {
      setBusy(true);
      setError(null);
      setRetry(null);
      const res = await interviewTurn(applicationId, answer, locale);
      setBusy(false);
      if (res.ok) {
        if (res.reply) {
          setTurns((x) => [...x, { role: "agent", text: res.reply ?? "" }]);
        }
        if (res.done) {
          setDone(true);
          router.refresh();
        }
        return;
      }
      setError(res.error ?? "failed");
      if (res.error === "closed") {
        router.refresh();
      } else {
        // The same answer again is recorded once (the server compares it with
        // the last one), so retrying never doubles it.
        setRetry(answer);
      }
    },
    [applicationId, locale, router],
  );

  // Opening the page starts or resumes: with no question waiting, ask for one.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const last = screening.transcript[screening.transcript.length - 1];
    if (!last || last.role === "candidate") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one request on mount
      void step(last?.role === "candidate" ? last.text : "");
    }
  }, [screening.transcript, step]);

  // The newest message into view by scrolling the conversation itself:
  // scrollIntoView would move the whole page under the site header.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy, error]);

  function send() {
    const answer = text.trim();
    if (!answer || busy || done) return;
    setTurns((x) => [...x, { role: "candidate", text: answer }]);
    setText("");
    void step(answer);
  }

  return (
    <div className={cn(card, "flex flex-col p-0 sm:p-0")}>
      <p className="text-muted-foreground border-border border-b px-5 py-3 text-sm text-pretty">
        {t("interviewHint")} {t("privacyReminder")}
      </p>
      <div
        ref={scroller}
        className="max-h-[50dvh] min-h-48 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
        aria-live="polite"
      >
        {turns.map((m, i) => (
          <div
            key={i}
            className={cn(
              "flex",
              m.role === "candidate" ? "justify-end" : "justify-start",
            )}
          >
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap text-pretty",
                m.role === "candidate"
                  ? "bg-foreground text-background rounded-br-md"
                  : "bg-muted text-foreground rounded-bl-md",
              )}
            >
              <span className="sr-only">
                {m.role === "candidate" ? t("you") : t("agentName")}:{" "}
              </span>
              {m.text}
            </div>
          </div>
        ))}
        {busy ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" />
            {t("thinking")}
          </p>
        ) : null}
        {error && error !== "closed" ? (
          <div className="border-border flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2 text-sm">
            <span className="text-foreground">{t(ERROR_KEY[error])}</span>
            {retry !== null ? (
              <button
                type="button"
                onClick={() => void step(retry)}
                className="text-primary-ink py-1 font-semibold underline underline-offset-4"
              >
                {t("retry")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {done ? (
        <p className="border-border text-foreground flex items-center gap-2 border-t px-5 py-4 text-sm font-medium">
          <CheckCircle2 className="text-primary-ink size-5 shrink-0" />
          {t("doneTitle")}
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="border-border flex items-end gap-2 border-t p-3"
        >
          <label className="sr-only" htmlFor="screening-answer">
            {t("answerPlaceholder")}
          </label>
          <textarea
            id="screening-answer"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder={t("answerPlaceholder")}
            disabled={busy || retry !== null}
            className="border-border bg-background text-foreground placeholder:text-muted-foreground min-h-11 flex-1 resize-none rounded-2xl border px-3 py-2.5 text-base focus-visible:outline-none sm:text-sm"
          />
          <Button
            type="submit"
            variant="ink"
            size="icon"
            disabled={busy || retry !== null || !text.trim()}
            aria-label={t("send")}
            className="size-11 shrink-0"
          >
            <Send />
          </Button>
        </form>
      )}
    </div>
  );
}
