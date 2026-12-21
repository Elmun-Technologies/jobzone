"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Link } from "@/i18n/navigation";
import { saveConsent } from "@/lib/consent";
import { LANGUAGE_CHOSEN_EVENT } from "@/lib/locale-choice";

/** Render only when no decision is stored and the language sheet has closed. */
export function ConsentBanner({
  deferred = false,
  hidden = false,
}: {
  deferred?: boolean;
  hidden?: boolean;
}) {
  const t = useTranslations("consent");
  const [waiting, setWaiting] = useState(deferred);
  useEffect(() => {
    if (!deferred) return;
    const onChosen = () => setWaiting(false);
    window.addEventListener(LANGUAGE_CHOSEN_EVENT, onChosen);
    return () => window.removeEventListener(LANGUAGE_CHOSEN_EVENT, onChosen);
  }, [deferred]);

  if (waiting || hidden) return null;

  return (
    <div
      // High z so it beats sticky headers and modals; fixed at bottom on
      // mobile, plate-shaped bar that respects safe-area on iOS. On phones it
      // sits above the fixed tab bar (h-14 + safe area) instead of on top of
      // it, which would bury the primary navigation until a choice is made.
      className="border-border bg-background/95 fixed inset-x-3 bottom-[calc(0.75rem+var(--tabbar))] z-[100] mx-auto max-w-2xl rounded-2xl border p-4 shadow-2xl backdrop-blur"
      role="dialog"
      aria-labelledby="consent-title"
      aria-describedby="consent-body"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p
            id="consent-title"
            className="text-foreground text-sm font-semibold"
          >
            {t("title")}
          </p>
          <p
            id="consent-body"
            className="text-muted-foreground mt-1 text-xs leading-relaxed"
          >
            {t("body")}{" "}
            <Link
              href="/privacy"
              className="text-primary-ink font-medium hover:underline"
            >
              {t("learnMore")}
            </Link>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => saveConsent("denied")}
            className="text-muted-foreground border-border hover:bg-muted rounded-md border px-3 py-1.5 text-xs font-medium"
          >
            {t("reject")}
          </button>
          <button
            type="button"
            onClick={() => saveConsent("granted")}
            className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background rounded-md px-3 py-1.5 text-xs font-semibold hover:opacity-90"
          >
            {t("accept")}
          </button>
        </div>
      </div>
    </div>
  );
}
