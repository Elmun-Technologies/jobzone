"use client";

import { ChevronRight, FileUp, MessageCircle, PencilLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import type { ResumeDraft } from "@/lib/data/resume-draft";
import { cn } from "@/lib/utils";

import { clearResumeTalk, ResumeAgent } from "./resume-agent";
import { ResumeWizard } from "./resume-wizard";

type Mode = "choose" | "chat" | "file" | "form";
const STASH_KEY = "jz_resume_draft";

/**
 * How a résumé begins: answer the agent's questions, upload an old one, or
 * fill in the form. All three end in the same form, where the person checks
 * everything and adds what the agent never sees (name, phone, place).
 *
 * Only the agent needs an account; the form stays open to guests as before.
 */
export function ResumeStudio({
  initial,
  next,
  start,
  signedIn,
}: {
  initial: ResumeDraft;
  next?: string;
  start: "chat" | "file" | null;
  signedIn: boolean;
}) {
  const t = useTranslations("resume.agent");
  const locale = useLocale();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(start && signedIn ? start : "choose");
  const [draft, setDraft] = useState(initial);

  // A form left half-filled (sign-in, a language change) goes on as a form.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (sessionStorage.getItem(STASH_KEY)) setMode("form");
    } catch {
      /* Restricted storage. */
    }
  }, []);

  function open(choice: "chat" | "file") {
    if (signedIn) return setMode(choice);
    const back = new URLSearchParams({ start: choice });
    if (next) back.set("next", next);
    router.push(
      `/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/resumes/new?${back}`)}`,
    );
  }

  if (mode === "form") return <ResumeWizard initial={draft} next={next} />;
  if (mode !== "choose")
    return (
      <ResumeAgent
        mode={mode}
        initial={draft}
        onBack={() => setMode("choose")}
        onForm={(ready) => {
          clearResumeTalk();
          setDraft(ready);
          setMode("form");
          window.scrollTo?.({ top: 0 });
        }}
      />
    );

  const choices = [
    {
      key: "chat",
      Icon: MessageCircle,
      title: t("chat"),
      help: t("chatHelp"),
      onClick: () => open("chat"),
    },
    {
      key: "file",
      Icon: FileUp,
      title: t("file"),
      help: t("fileHelp"),
      onClick: () => open("file"),
    },
    {
      key: "form",
      Icon: PencilLine,
      title: t("form"),
      help: t("formHelp"),
      onClick: () => setMode("form"),
    },
  ];
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-foreground text-[clamp(1.75rem,3.6vw,2.6rem)] leading-[1.06] font-light tracking-[-0.045em] text-balance">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-3 text-pretty">{t("subtitle")}</p>
      <ul className="mt-8 space-y-3">
        {choices.map(({ key, Icon, title, help, onClick }) => (
          <li key={key}>
            <button
              type="button"
              onClick={onClick}
              className={cn(
                "flex w-full items-center gap-4 rounded-2xl p-5 text-left transition-colors",
                key === "chat"
                  ? "bg-primary text-primary-foreground hover:brightness-95"
                  : "border-border bg-card text-foreground hover:border-foreground/30 border",
              )}
            >
              <Icon className="size-6 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <span
                  className={cn(
                    "mt-0.5 block text-sm text-pretty",
                    key === "chat" ? "opacity-80" : "text-muted-foreground",
                  )}
                >
                  {help}
                </span>
              </span>
              <ChevronRight
                className="size-5 shrink-0 opacity-60"
                aria-hidden
              />
            </button>
          </li>
        ))}
      </ul>
      {!signedIn ? (
        <p className="text-muted-foreground mt-4 text-sm">{t("signIn")}</p>
      ) : null}
    </div>
  );
}
