"use client";

import { Check, Copy, ExternalLink, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { startTelegramLink, unlinkTelegram } from "@/lib/actions/telegram-link";
import type { TelegramLinkState } from "@/lib/data/telegram-link";
import { botStartCommand, botUrl } from "@/lib/telegram-link";
import { cn } from "@/lib/utils";

/**
 * Connects the person's Telegram, the web twin of the app's notification
 * settings row. Two steps on purpose: the click mints a token on the server,
 * then a real link opens Telegram (a window opened after an await is what
 * pop-up blockers stop). After pressing Start in the bot, "Check" reloads the
 * state from the server.
 */
export function TelegramLinkCard({
  locale,
  state,
  intro,
}: {
  locale: string;
  state: TelegramLinkState;
  /** The paragraph under the title: what linking gives on this page. */
  intro: string;
}) {
  const t = useTranslations("settings.telegram");
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const connect = () =>
    startTransition(async () => {
      setError(null);
      const res = await startTelegramLink();
      if ("url" in res) {
        setCopied(false);
        setUrl(res.url);
      } else
        setError(
          res.error === "signed_out"
            ? t("errSignedOut")
            : res.error === "no_bot"
              ? t("noBot")
              : t("errUnknown"),
        );
    });

  const unlink = () =>
    startTransition(async () => {
      setError(null);
      const res = await unlinkTelegram(locale);
      if (!res.ok) setError(t("errUnknown"));
      setUrl(null);
      router.refresh();
    });

  const check = () => startTransition(() => router.refresh());
  const chat = botUrl(state.bot);
  const command = botStartCommand(url);
  const copy = async () => {
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      // Clipboard blocked: the command is on the page, to select by hand.
    }
  };

  return (
    <section
      id="telegram"
      className="border-border mt-8 scroll-mt-24 rounded-2xl border p-5"
    >
      <h2 className="text-foreground flex items-center gap-2 text-lg font-semibold">
        <Send className="size-5 shrink-0" aria-hidden />
        {t("title")}
      </h2>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed text-pretty">
        {intro}
      </p>

      {state.linked ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="text-foreground inline-flex min-w-0 items-center gap-2 text-sm font-medium">
            <Check className="size-4 shrink-0" aria-hidden />
            <span className="truncate">
              {state.username
                ? t("linkedAs", { username: state.username })
                : t("linked")}
            </span>
          </span>
          <div className="flex flex-wrap gap-2">
            {chat ? (
              <a
                href={chat}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
              >
                {t("openBot")}
                <ExternalLink aria-hidden />
              </a>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={unlink}
              disabled={pending}
            >
              {pending ? t("unlinking") : t("unlink")}
            </Button>
          </div>
        </div>
      ) : !state.bot ? (
        <p className="text-muted-foreground mt-4 text-sm">{t("noBot")}</p>
      ) : url ? (
        <div className="mt-4 space-y-3">
          <ol className="text-foreground list-decimal space-y-1 pl-5 text-sm leading-relaxed">
            <li>{t("step1")}</li>
            <li>{t("step2")}</li>
            <li>{t("step3")}</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
            >
              {t("open")}
              <ExternalLink aria-hidden />
            </a>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={check}
              disabled={pending}
            >
              {pending ? t("checking") : t("check")}
            </Button>
          </div>
          {command ? (
            <div className="border-border space-y-2 rounded-xl border p-3">
              <p className="text-muted-foreground text-sm">
                {t("commandHint", { bot: `@${state.bot?.replace(/^@/, "")}` })}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-foreground min-w-0 text-xs break-all select-all">
                  {command}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={copy}
                >
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                  {copied ? t("copied") : t("copy")}
                </Button>
              </div>
            </div>
          ) : null}
          <p className="text-muted-foreground text-xs">{t("expires")}</p>
        </div>
      ) : (
        <div className="mt-4">
          <Button
            type="button"
            variant="ink"
            size="sm"
            onClick={connect}
            disabled={pending}
          >
            {pending ? t("connecting") : t("connect")}
          </Button>
        </div>
      )}

      {error ? (
        <p role="alert" className="text-destructive mt-3 text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
