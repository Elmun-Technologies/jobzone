import { ArrowUpRight, Send } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { cn } from "@/lib/utils";

/** The employer's Telegram link from an imported post's @username, or null. */
export function telegramContactHref(contact: string | null): string | null {
  const m = /^@?([A-Za-z][A-Za-z0-9_]{3,31})$/.exec((contact ?? "").trim());
  return m ? `https://t.me/${m[1]}` : null;
}

/** Only http(s) links leave the page. */
export function safeSourceHref(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/**
 * The action on a vacancy imported from a public source (0109), in place of
 * "apply": nobody on the platform receives applications for it, so the
 * seeker goes to the original post, or writes to the employer directly. The
 * phone, when the post gave one, is the page's usual PhoneLink.
 */
export async function SourceCta({
  sourceName,
  sourceUrl,
  sourceContact,
  className,
  compact = false,
}: {
  sourceName: string | null;
  sourceUrl: string | null;
  sourceContact: string | null;
  className?: string;
  /** The phone bar: one button, no note. */
  compact?: boolean;
}) {
  const t = await getTranslations("jobs");
  const href = safeSourceHref(sourceUrl);
  const tg = telegramContactHref(sourceContact);
  const primary = tg ?? href;
  if (!primary) return null;

  const button =
    "bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors";

  if (compact) {
    return (
      <a
        href={primary}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className={cn(button, "text-sm", className)}
      >
        {tg ? t("sourceTelegram") : t("sourceOpen")}
        {tg ? <Send className="size-4" /> : <ArrowUpRight className="size-4" />}
      </a>
    );
  }

  return (
    <div>
      {tg ? (
        <a
          href={tg}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className={cn(button, className)}
        >
          {t("sourceTelegram")}
          <Send className="size-4" />
        </a>
      ) : null}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className={cn(
            tg
              ? "border-border text-foreground hover:border-foreground/25 mt-3 flex items-center justify-center gap-2 rounded-full border py-2.5 text-sm font-semibold transition-colors"
              : cn(button, className),
          )}
        >
          {t("sourceOpen")}
          <ArrowUpRight className="size-4" />
        </a>
      ) : null}
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {t("sourceNote", { source: sourceName ?? "" })}
      </p>
    </div>
  );
}
